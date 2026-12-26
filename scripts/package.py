"""Build the extension package with Python's standard library."""
import json
import mimetypes
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
META = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
LOCK = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
SCHEMA = "http://schemas.microsoft.com/developer/vsx-schema/2011"
SCREENSHOTS = "assets/screenshots/"
RAW_URL = "https://raw.githubusercontent.com/imlst/DepsPug/main/"
ET.register_namespace("", SCHEMA)


def manifest():
    xml = ET.parse(ROOT / "scripts/template.vsixmanifest").getroot()
    header = xml.find("{*}Metadata")
    header.find("{*}Identity").attrib.update(
        Id=META["name"], Publisher=META["publisher"], Version=META["version"]
    )
    header.find("{*}DisplayName").text = META["displayName"]
    header.find("{*}Description").text = META["description"]
    header.find("{*}Tags").text = ",".join(META["keywords"])
    header.find("{*}Categories").text = ",".join(META["categories"])
    properties = header.find("{*}Properties")
    repository = META["repository"]["url"].removesuffix(".git")
    for key, value in {
        "Links.Source": repository,
        "Links.GitHub": repository,
        "Links.Getstarted": META["homepage"],
        "Links.Learn": META["homepage"],
        "Links.Support": META["bugs"]["url"],
        "Branding.Color": META["galleryBanner"]["color"],
        "Branding.Theme": META["galleryBanner"]["theme"],
    }.items():
        ET.SubElement(properties, f"{{{SCHEMA}}}Property",
                      Id="Microsoft.VisualStudio.Services." + key, Value=value)
    header.find(".//{*}Property[@Id='Microsoft.VisualStudio.Code.Engine']").set(
        "Value", META["engines"]["vscode"]
    )
    icon = "extension/" + META["icon"]
    header.find("{*}Icon").text = icon
    xml.find(".//{*}Asset[@Type='Microsoft.VisualStudio.Services.Icons.Default']").set("Path", icon)
    return ET.tostring(xml, encoding="utf-8", xml_declaration=True)


def collect():
    # Keep tests, editor settings and developer tools out of the VSIX.
    files = [ROOT / "package.json", ROOT / "README.md", ROOT / "CHANGELOG.md", ROOT / "LICENSE"]
    for folder in ("assets", "src"):
        files.extend((ROOT / folder).rglob("*"))
    for name, info in LOCK["packages"].items():
        if not name or info.get("dev"):
            continue
        directory = ROOT / name
        pkg = directory / "package.json"
        if not pkg.exists() or json.loads(pkg.read_text(encoding="utf-8"))["version"] != info["version"]:
            sys.exit(f"Missing or mismatched {name}. Run npm ci first.")
        files.extend(f for f in directory.rglob("*") if "node_modules" not in f.relative_to(directory).parts)
    return {"extension/" + p.relative_to(ROOT).as_posix(): p for p in sorted(files)
            if p.is_file() and not p.is_symlink() and p.name != ".DS_Store"
            and ROOT / SCREENSHOTS not in p.parents}


def content_types(paths):
    xml = ET.Element("Types", xmlns="http://schemas.openxmlformats.org/package/2006/content-types")
    types = {"vsixmanifest": "text/xml", "js": "text/javascript", "json": "application/json",
             "md": "text/markdown", "png": "image/png"}
    for name in paths:
        ext = Path(name).suffix[1:].lower()
        if not ext:
            ET.SubElement(xml, "Override", PartName="/" + name, ContentType="text/plain")
        elif ext not in types:
            types[ext] = mimetypes.guess_type(name)[0] or "application/octet-stream"
    for ext, mime in types.items():
        ET.SubElement(xml, "Default", Extension=ext, ContentType=mime)
    return ET.tostring(xml, encoding="utf-8", xml_declaration=True)


def main():
    files = collect()
    for required in (META["main"], META["icon"], "README.md", "CHANGELOG.md"):
        if "extension/" + Path(required).as_posix() not in files:
            sys.exit(f"Missing {required} in build. Check collect().")
    out = ROOT / "dist" / (META["name"] + "-" + META["version"] + ".vsix")
    out.parent.mkdir(exist_ok=True)
    with ZipFile(out, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types(files))
        archive.writestr("extension.vsixmanifest", manifest())
        for name, source in files.items():
            if name == "extension/README.md":
                # VS Code requires HTTPS image URLs in the extension details view.
                readme = source.read_text(encoding="utf-8")
                for prefix in ("](", 'src="'):
                    readme = readme.replace(prefix + SCREENSHOTS, prefix + RAW_URL + SCREENSHOTS)
                archive.writestr(name, readme)
            else:
                archive.write(source, name)
    with ZipFile(out) as archive:
        if archive.testzip() is not None:
            sys.exit("VSIX validation failed.")
    print(out.relative_to(ROOT))


if __name__ == "__main__":
    main()
