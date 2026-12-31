import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { join, resolve } from "node:path";
import { get, put } from "@vercel/blob";
import { unzipSync, strFromU8 } from "fflate";
import { DOMParser, parseHTML } from "linkedom";

const local = process.env.SE_OUTPUT;
const token = process.env.SE_BLOB_READ_WRITE_TOKEN;
const limit = Number(process.env.SE_LIMIT || 100);
if (!local && !token) throw new Error("Provide SE_OUTPUT or SE_BLOB_READ_WRITE_TOKEN");
if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Invalid SE_LIMIT");
const catalogPath = "standard-ebooks/catalog.json";
let catalogEtag;
const options = { access: "public", token };
const { PATH, HOME, LANG, JAVA_HOME } = process.env;
const env = { PATH, HOME, LANG, JAVA_HOME };
const version = execFileSync("se", ["--version"], { env, encoding: "utf8" }).trim();

async function loadCatalog() {
  if (local) {
    try {
      return JSON.parse(await readFile(join(local, catalogPath), "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }
  const result = await get(catalogPath, options);
  if (!result) return [];
  if (!result.stream) throw new Error("Cannot read catalog");
  catalogEtag = result.blob.etag.replace(/^W\//, "");
  return new Response(result.stream).json();
}

async function save(path, data, contentType) {
  if (local) {
    const file = resolve(local, path);
    await mkdir(resolve(file, ".."), { recursive: true });
    await writeFile(file, data);
    return new URL(path, process.env.SE_LOCAL_URL || "http://localhost:8080/").href;
  }
  const blob = await put(path, data, {
    ...options,
    contentType,
    allowOverwrite: path !== catalogPath || Boolean(catalogEtag),
    ifMatch: path === catalogPath ? catalogEtag : undefined,
    addRandomSuffix: false,
    cacheControlMaxAge: path === catalogPath ? 60 : 31536000,
  });
  if (path === catalogPath) catalogEtag = blob.etag;
  return blob.url;
}

async function* repositories() {
  const query = `query($endCursor:String){
    organization(login:"standardebooks"){
      repositories(first:40,after:$endCursor,privacy:PUBLIC,orderBy:{field:PUSHED_AT,direction:DESC}){
        nodes{name isFork isArchived defaultBranchRef{target{oid}}}
        pageInfo{hasNextPage endCursor}
      }
    }
  }`;
  let cursor;
  do {
    const args = ["api", "--hostname", "github.com", "graphql", "-f", "query=" + query];
    if (cursor) args.push("-f", "endCursor=" + cursor);
    let page;
    for (let attempt = 1; !page; attempt++) {
      try {
        page = JSON.parse(execFileSync("gh", args, { encoding: "utf8", timeout: 60000 })).data
          .organization.repositories;
        if (!page) throw new Error("No repository list");
      } catch (error) {
        if (attempt === 3) throw error;
        await delay(2000 * attempt);
      }
    }
    for (const repo of page.nodes) {
      if (
        repo.isFork ||
        repo.isArchived ||
        !repo.defaultBranchRef ||
        !/^[a-z0-9-]+(_[a-z0-9-]+)+$/.test(repo.name)
      )
        continue;
      yield { name: repo.name, sha: repo.defaultBranchRef.target.oid };
    }
    cursor = page.pageInfo.hasNextPage && page.pageInfo.endCursor;
  } while (cursor);
}

async function build({ name, sha }, cwd) {
  execFileSync(
    "gh",
    [
      "repo",
      "clone",
      "https://github.com/standardebooks/" + name,
      "source",
      "--",
      "--depth=1",
      "--quiet",
    ],
    { cwd, timeout: 90000 },
  );
  const head = execFileSync("git", ["-C", "source", "rev-parse", "HEAD"], {
    cwd,
    encoding: "utf8",
  }).trim();
  if (head !== sha) throw new Error("Source changed during sync");
  execFileSync("se", ["build", "--check", "source"], { cwd, env, timeout: 240000 });
  const file = (await readdir(cwd)).find(
    (f) => f.endsWith(".epub") && !f.endsWith("_advanced.epub"),
  );
  if (!file) throw new Error("Missing standard edition");
  const epub = await readFile(join(cwd, file));
  const files = unzipSync(epub, {
    filter: (entry) =>
      entry.name === "epub/content.opf" || entry.name.startsWith("epub/images/cover."),
  });
  const doc = new DOMParser().parseFromString(
    strFromU8(files["epub/content.opf"]),
    "application/xml",
  );
  const values = (tag) =>
    Array.from(doc.getElementsByTagName("dc:" + tag), (el) => el.textContent.trim()).filter(
      Boolean,
    );
  const urlPath = values("identifier")[0]?.match(
    /^https:\/\/standardebooks\.org(\/ebooks\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)+)$/,
  )?.[1];
  const title = values("title")[0];
  const author = values("creator").join(", ");
  const date = values("date")[0];
  if (
    !urlPath ||
    urlPath.slice("/ebooks/".length).replaceAll("/", "_").slice(0, 100) !== name ||
    !title ||
    !author ||
    !Number.isFinite(Date.parse(date)) ||
    date.startsWith("1900-")
  ) {
    throw new Error("Unexpected edition metadata");
  }
  const summary = parseHTML("<body>" + (values("description")[0] ?? "") + "</body>")
    .document.documentElement.textContent.replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
  const cover = files["epub/images/cover.jpg"];
  if (!cover?.length) throw new Error("Missing JPEG cover");
  const prefix =
    "standard-ebooks/" + name + "/" + sha + "/" + version.replace(/[^a-zA-Z0-9.-]/g, "-");
  const epubUrl = await save(prefix + ".epub", epub, "application/epub+zip");
  const coverUrl = await save(prefix + ".jpg", Buffer.from(cover), "image/jpeg");
  return {
    name,
    sha,
    version,
    title,
    author,
    date,
    summary,
    subjects: values("subject"),
    urlPath,
    epubUrl,
    coverUrl,
  };
}

const catalog = new Map((await loadCatalog()).map((book) => [book.name, book]));
const pending = [];
for await (const repo of repositories()) {
  const book = catalog.get(repo.name);
  if (book?.sha === repo.sha && book.version === version) continue;
  pending.push(repo);
  if (pending.length === limit) break;
}
console.log(pending.length, "editions pending");
let updated = 0;
async function publish() {
  const books = [...catalog.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name),
  );
  console.log(await save(catalogPath, JSON.stringify(books), "application/json"));
}
for (const repo of pending) {
  const cwd = await mkdtemp(join(tmpdir(), "se-"));
  try {
    const book = await build(repo, cwd);
    catalog.set(book.name, book);
    console.log("Built", book.name);
    updated++;
  } catch (error) {
    console.error(repo.name, error.message);
    process.exitCode = 1;
    continue;
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
  if (updated % 25 === 0) await publish();
}
if (updated % 25) await publish();
console.log(updated, "updated,", catalog.size, "available");
