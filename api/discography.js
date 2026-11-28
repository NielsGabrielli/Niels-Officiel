const crypto = require("crypto");

const COOKIE_NAME = "niels_admin_session";
const DISCO_BLOB_PATH = "niels-discography.json";
const MAX_IMAGE_BYTES = 3.5 * 1024 * 1024;

const DEFAULT_DISCO = {
  version: 1,
  title: "Live session 2025",
  year: "2025",
  tag: "EP",
  coverImage: "assets/rondelle-niels-ep.webp",
  coverAlt: "Pochette vinyle — Live session 2025",
  embedUrl:
    "https://open.spotify.com/embed/artist/5C0d46d4MEqwlUAzIjceqD?utm_source=generator",
  spotifyUrl: "https://open.spotify.com/artist/5C0d46d4MEqwlUAzIjceqD",
  seeMoreUrl:
    "https://open.spotify.com/intl-fr/artist/5C0d46d4MEqwlUAzIjceqD",
};

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  header.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  });
  return out;
}

function b64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromB64url(str) {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + pad;
  return Buffer.from(b64, "base64");
}

function getSessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 16) return null;
  return secret;
}

function verifySigned(token, secret) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = b64url(
    crypto.createHmac("sha256", secret).update(payload).digest()
  );
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(fromB64url(payload).toString("utf8"));
    if (!data || typeof data !== "object") return null;
    if (typeof data.exp !== "number" || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function getSessionUser(req) {
  const secret = getSessionSecret();
  if (!secret) return null;
  const cookies = parseCookies(req);
  const data = verifySigned(cookies[COOKIE_NAME], secret);
  if (!data || data.typ !== "session") return null;
  return data;
}

function hasBlob() {
  return Boolean(
    process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN
  );
}

function extractSpotifyPath(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";

  const iframeSrc = value.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
  const candidate = iframeSrc ? iframeSrc[1].trim() : value;

  try {
    const u = new URL(candidate);
    if (!/spotify\.com$/i.test(u.hostname) && !/\.spotify\.com$/i.test(u.hostname)) {
      return "";
    }
    const path = u.pathname.replace(/^\/embed/, "");
    const match = path.match(
      /^(?:\/intl-[a-z]{2})?\/(album|artist|track|playlist|episode|show)\/([a-zA-Z0-9]+)/i
    );
    if (!match) return "";
    return `${match[1].toLowerCase()}/${match[2]}`;
  } catch {
    return "";
  }
}

function toEmbedUrl(raw) {
  const path = extractSpotifyPath(raw);
  if (!path) {
    const fallback = String(raw || "").trim();
    if (/^https:\/\/open\.spotify\.com\/embed\//i.test(fallback)) return fallback;
    return "";
  }
  return `https://open.spotify.com/embed/${path}?utm_source=generator`;
}

function toSpotifyUrl(raw, embedUrl) {
  const direct = String(raw || "").trim();
  if (/^https:\/\/open\.spotify\.com\//i.test(direct) && !/\/embed\//i.test(direct)) {
    return direct;
  }
  const path = extractSpotifyPath(direct || embedUrl);
  if (!path) return DEFAULT_DISCO.spotifyUrl;
  return `https://open.spotify.com/${path}`;
}

function normalizePayload(input) {
  const src = input && typeof input === "object" ? input : {};
  const embedInput =
    src.embedUrl != null
      ? src.embedUrl
      : src.embed != null
        ? src.embed
        : DEFAULT_DISCO.embedUrl;
  const embedUrl = toEmbedUrl(embedInput) || DEFAULT_DISCO.embedUrl;
  const spotifyUrl = toSpotifyUrl(src.spotifyUrl, embedUrl);
  const seeMoreRaw = String(src.seeMoreUrl || "").trim();
  return {
    version: 1,
    title: String(src.title || "").trim() || DEFAULT_DISCO.title,
    year: String(src.year || "").trim() || DEFAULT_DISCO.year,
    tag: String(src.tag || "").trim() || DEFAULT_DISCO.tag,
    coverImage:
      String(src.coverImage || "").trim() || DEFAULT_DISCO.coverImage,
    coverAlt:
      String(src.coverAlt || "").trim() ||
      `Pochette vinyle — ${String(src.title || DEFAULT_DISCO.title).trim()}`,
    embedUrl,
    spotifyUrl,
    seeMoreUrl: seeMoreRaw || spotifyUrl || DEFAULT_DISCO.seeMoreUrl,
    updatedAt: new Date().toISOString(),
  };
}

function emptyDisco() {
  return normalizePayload(DEFAULT_DISCO);
}

async function readDiscoBlob() {
  if (!hasBlob()) return null;
  try {
    const { get } = require("@vercel/blob");
    const result = await get(DISCO_BLOB_PATH, { access: "private" });
    if (!result || result.statusCode === 404 || !result.stream) {
      return emptyDisco();
    }
    const text = await new Response(result.stream).text();
    if (!text) return emptyDisco();
    return normalizePayload(JSON.parse(text));
  } catch (err) {
    console.error("discography blob read", err);
    return emptyDisco();
  }
}

async function writeDiscoBlob(payload) {
  if (!hasBlob()) {
    const err = new Error("blob_required");
    err.code = "blob_required";
    throw err;
  }
  const { put } = require("@vercel/blob");
  const data = normalizePayload(payload);
  await put(DISCO_BLOB_PATH, JSON.stringify(data, null, 2), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
  return data;
}

function safeFileName(name) {
  return String(name || "cover")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
}

async function uploadCoverImage({ fileName, contentType, dataBase64 }) {
  if (!hasBlob()) {
    const err = new Error("blob_required");
    err.code = "blob_required";
    throw err;
  }
  const raw = String(dataBase64 || "");
  const base64 = raw.includes(",") ? raw.split(",").pop() : raw;
  const buffer = Buffer.from(base64, "base64");
  if (!buffer.length) {
    const err = new Error("empty_file");
    err.code = "empty_file";
    throw err;
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    const err = new Error("file_too_large");
    err.code = "file_too_large";
    throw err;
  }
  const type = String(contentType || "image/jpeg");
  if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(type)) {
    const err = new Error("invalid_type");
    err.code = "invalid_type";
    throw err;
  }
  const ext = type.includes("png")
    ? "png"
    : type.includes("webp")
      ? "webp"
      : type.includes("gif")
        ? "gif"
        : "jpg";
  const pathname = `discography/${Date.now()}-${safeFileName(fileName).replace(/\.[a-z0-9]+$/, "")}.${ext}`;
  const { put } = require("@vercel/blob");
  const uploaded = await put(pathname, buffer, {
    access: "private",
    contentType: type,
    addRandomSuffix: true,
  });
  const mediaUrl = `/api/discography-media?p=${encodeURIComponent(uploaded.pathname)}`;
  return { url: mediaUrl, pathname: uploaded.pathname };
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.end();
    return;
  }

  if (req.method === "GET") {
    const data = (await readDiscoBlob()) || emptyDisco();
    json(res, 200, data);
    return;
  }

  if (req.method !== "POST") {
    json(res, 405, { ok: false, error: "method_not_allowed" });
    return;
  }

  let body;
  try {
    body = await readBody(req);
  } catch {
    json(res, 400, { ok: false, error: "invalid_json" });
    return;
  }

  const action = body && body.action;

  if (action === "get" || !action) {
    const data = (await readDiscoBlob()) || emptyDisco();
    json(res, 200, data);
    return;
  }

  const session = getSessionUser(req);
  if (!session) {
    json(res, 401, { ok: false, error: "unauthorized" });
    return;
  }

  if (action === "publish") {
    if (!hasBlob()) {
      json(res, 503, {
        ok: false,
        error: "blob_required",
        message:
          "Blob Store Vercel requis pour publier la discographie. Connectez un Blob au projet puis redeployez.",
      });
      return;
    }
    try {
      const saved = await writeDiscoBlob(body.data || body.payload || body);
      json(res, 200, { ok: true, data: saved });
    } catch (err) {
      console.error("discography publish", err);
      json(res, 500, { ok: false, error: "persist_failed" });
    }
    return;
  }

  if (action === "uploadImage") {
    try {
      const uploaded = await uploadCoverImage({
        fileName: body.fileName,
        contentType: body.contentType,
        dataBase64: body.dataBase64,
      });
      json(res, 200, { ok: true, ...uploaded });
    } catch (err) {
      console.error("discography uploadImage", err);
      const code = err && err.code ? err.code : "upload_failed";
      const status =
        code === "blob_required"
          ? 503
          : code === "file_too_large" ||
              code === "invalid_type" ||
              code === "empty_file"
            ? 400
            : 500;
      json(res, status, {
        ok: false,
        error: code,
        message:
          code === "blob_required"
            ? "Blob Store Vercel requis pour téléverser des images."
            : code === "file_too_large"
              ? "Image trop lourde (max ~3,5 Mo)."
              : code === "invalid_type"
                ? "Type d’image non supporté (JPG, PNG ou WebP)."
                : code === "empty_file"
                  ? "Fichier image vide."
                  : "Échec du téléversement. Réessayez avec un JPG plus léger.",
      });
    }
    return;
  }

  json(res, 400, { ok: false, error: "unknown_action" });
};
