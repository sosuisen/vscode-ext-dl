#!/usr/bin/env node
const https = require("https");
const fs = require("fs");
const zlib = require("zlib");

const url = process.argv[2];
if (!url) {
  console.error("Usage: node vscode-ext-dl.js <marketplace-url>");
  console.error(
    "Example: node vscode-ext-dl.js https://marketplace.visualstudio.com/items?itemName=redhat.java"
  );
  process.exit(1);
}

const match = url.match(/itemName=([^&]+)/);
if (!match) {
  console.error("Error: URL must contain itemName parameter");
  process.exit(1);
}

const [publisher, extension] = match[1].split(".");
if (!publisher || !extension) {
  console.error("Error: itemName must be in format publisher.extension");
  process.exit(1);
}

console.log(`Publisher: ${publisher}`);
console.log(`Extension: ${extension}`);

function fetch(url) {
  return new Promise((resolve, reject) => {
    const request = (reqUrl) => {
      https
        .get(reqUrl, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            request(res.headers.location);
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          const chunks = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () => resolve(Buffer.concat(chunks)));
          res.on("error", reject);
        })
        .on("error", reject);
    };
    request(url);
  });
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const request = (reqUrl) => {
      https
        .get(reqUrl, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            request(res.headers.location);
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          const file = fs.createWriteStream(dest);
          const encoding = res.headers["content-encoding"];
          const stream =
            encoding === "gzip" ? res.pipe(zlib.createGunzip()) : res;
          stream.pipe(file);
          file.on("finish", () => {
            file.close();
            resolve();
          });
          file.on("error", (err) => {
            fs.unlink(dest, () => {});
            reject(err);
          });
        })
        .on("error", reject);
    };
    request(url);
  });
}

(async () => {
  try {
    console.log(`Fetching page: ${url}`);
    const html = (await fetch(url)).toString();

    const versionMatch = html.match(/"VersionValue"\s*:\s*"([^"]+)"/);
    if (!versionMatch) {
      console.error("Error: Could not find version on the page");
      process.exit(1);
    }

    const version = versionMatch[1];
    console.log(`Version: ${version}`);

    const downloadUrl = `https://marketplace.visualstudio.com/_apis/public/gallery/publishers/${publisher}/vsextensions/${extension}/${version}/vspackage`;
    console.log(`Download URL: ${downloadUrl}`);

    const filename = `${publisher}.${extension}-${version}.vsix`;
    console.log(`Downloading to: ${filename}`);

    await download(downloadUrl, filename);
    console.log(`Done: ${filename}`);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
})();
