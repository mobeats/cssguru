export interface Env {
  OPENAI_API_KEY: string;
}

const ALLOWED_ORIGINS = new Set([
  "https://cssguru.de",
  "https://www.cssguru.de",
]);

const MAX_REQUEST_BYTES = 17_000_000;
const MAX_IMAGE_DATA_URL_LENGTH = 16_800_000;

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  cors: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

// Only download HTTPS image URLs. Redirects are checked again before fetching.
function safeImageUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.includes(":") ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
    ) return null;
    return url;
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function downloadImage(source: string) {
  let current = source;
  let response: Response | null = null;

  for (let redirects = 0; redirects <= 3; redirects++) {
    const url = safeImageUrl(current);
    if (!url) return null;

    response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirects === 3) return null;
      current = new URL(location, url).toString();
      continue;
    }
    break;
  }

  if (!response || !response.ok || !response.body) return null;

  const mime = (response.headers.get("content-type") || "")
    .split(";")[0].trim().toLowerCase();
  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
  };
  const extension = extensions[mime];
  if (!extension || Number(response.headers.get("content-length") || "0") > 5 * 1024 * 1024) {
    return null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > 5 * 1024 * 1024) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }

  return {
    base64: bytesToBase64(bytes),
    contentType: mime,
    extension,
    size,
  };
}

async function bundleImages(html: string, css: string) {
  const assets: Record<string, { base64: string; contentType: string }> = {};
  const warnings: string[] = [];
  const cache = new Map<string, string | null>();
  let total = 0;
  let number = 1;

  async function localPath(sourceUrl: string): Promise<string | null> {
    if (cache.has(sourceUrl)) return cache.get(sourceUrl) || null;
    if (number > 8 || total >= 12 * 1024 * 1024) {
      warnings.push("Bildlimit erreicht");
      cache.set(sourceUrl, null);
      return null;
    }

    try {
      const image = await downloadImage(sourceUrl);
      if (!image || total + image.size > 12 * 1024 * 1024) {
        warnings.push("Bild konnte nicht heruntergeladen werden");
        cache.set(sourceUrl, null);
        return null;
      }

      const path = "images/image-" + String(number).padStart(2, "0") + "." + image.extension;
      number++;
      total += image.size;
      assets[path] = {
        base64: image.base64,
        contentType: image.contentType,
      };
      cache.set(sourceUrl, path);
      return path;
    } catch {
      warnings.push("Bildquelle nicht erreichbar");
      cache.set(sourceUrl, null);
      return null;
    }
  }

  const imgTags = [...html.matchAll(/<img\b[^>]*>/gi)];
  for (const match of imgTags) {
    const tag = match[0];
    const src = tag.match(/\bsrc\s*=\s*(["'])(https:\/\/[^"']+)\1/i);
    if (!src) continue;
    const path = await localPath(src[2]);
    if (path) html = html.replace(tag, tag.replace(src[0], 'src="' + path + '"'));
  }

  const cssUrls = [...css.matchAll(/url\(\s*(["']?)(https:\/\/[^)'"]+)\1\s*\)/gi)];
  for (const match of cssUrls) {
    const path = await localPath(match[2]);
    if (path) css = css.replace(match[0], 'url("' + path + '")');
  }

  return { html, css, assets, warnings };
}

const DESIGN_PROMPT = `Rekonstruiere dieses Website-Design möglichst detailgetreu als vollständige responsive Website. Analysiere Layout, Farben, Typografie, Abstände und alle sichtbaren Komponenten. Erstelle semantisches HTML5, vollständiges CSS3 mit Mobile Media Queries und bei Bedarf Vanilla JavaScript. Erfinde keine großen zusätzlichen Sektionen.

BILDER, LOGOS UND GRAFIKEN – besonders wichtig:
- Lass sichtbare Bildbereiche, Logos, Produktbilder, Fotos, Illustrationen und Icons nicht einfach weg. Setze sie im HTML an der passenden Stelle um.
- WICHTIG: Du bekommst nur einen Screenshot, nicht die Originaldateien. Erkenne deshalb alle sichtbaren echten Fotos und Produktbilder als zuschneidbare Bildbereiche.
- Für jedes sichtbare Foto/Produktbild gib einen Bildbereich in imageRegions zurück. Koordinaten sind normierte Dezimalwerte von 0 bis 1 bezogen auf das gesamte hochgeladene Bild: x, y, width, height. x/y sind linke obere Ecke; width/height sind die Größe.
- Nummeriere Bildbereiche in Leserichtung von oben nach unten und links nach rechts: region-01, region-02 usw. Erfasse jedes eigenständige Foto einzeln, auch zwei nebeneinanderliegende Kartenbilder. Schneide möglichst nur das Foto selbst aus, nicht Überschrift, Beschreibung oder Button.
- Verwende für diese Bereiche zwingend echte <img>-Elemente mit src="images/screenshot-01.png", src="images/screenshot-02.png" usw. Die Dateinummer muss zu region-01, region-02 usw. passen. CSSGuru schneidet diese Bereiche anschließend aus dem hochgeladenen Screenshot aus und speichert sie im ZIP.
- Erzeuge keine erfundenen Bildadressen und schreibe für erkannte Screenshot-Bildbereiche keine figcaption als Ersatz. Wenn kein Foto sichtbar ist, gib imageRegions als leeres Array zurück.
- Ein Logo muss immer sichtbar umgesetzt werden: Wenn es sich aus dem Screenshot erkennen lässt, baue es möglichst ähnlich als inline-SVG direkt im HTML oder als gestaltetes Textlogo mit CSS nach. Verwende keine leere Bildfläche und keinen bloßen Alt-Text als Ersatz.
- Kleine Symbole und einfache Grafiken bevorzugt als inline-SVG erstellen. Das SVG muss direkt im HTML stehen, damit es auch im ZIP-Export enthalten ist.
- WICHTIG: Für jedes Foto/Produktbild, das im hochgeladenen Screenshot sichtbar ist, hat der Screenshot-Ausschnitt immer Vorrang vor externen Bildadressen. Gib dafür imageRegions zurück und verwende im HTML zwingend src="images/screenshot-01.png", src="images/screenshot-02.png" usw. Verwende für diese sichtbaren Motive KEINE HTTPS-Bildadresse.
- Die Reihenfolge der Foto-<img>-Elemente im HTML muss exakt der Reihenfolge der Einträge in imageRegions entsprechen (oben nach unten, links nach rechts). Logos und reine Icons dürfen inline-SVG bleiben und zählen nicht als Foto-Bildbereiche.
- Externe HTTPS-Bildadressen sind nur für zusätzliche Bilder erlaubt, die nicht im Screenshot sichtbar sind.
- Verwende für Fotos keine bloßen figcaption-Beschreibungen als Ersatz für das Bild.
- Wenn keine verlässliche Bilddatei-Adresse vorliegt, erstelle eine passende, optisch ansprechende SVG-Illustration oder CSS-Grafik als eingebetteten Bestandteil der Seite, statt ein kaputtes <img>-Element auszugeben.
- Jedes echte <img>-Element braucht ein sinnvolles alt-Attribut, eine gültige src-Adresse und sollte mit CSS responsiv dargestellt werden (max-width:100%; height:auto;).
- Bevorzuge selbst enthaltene Inhalte (inline-SVG, CSS-Grafiken und Textlogos), damit Vorschau und ZIP-Export ohne zusätzliche Bilddateien funktionieren.
- Keine externen JavaScript- oder CSS-Abhängigkeiten für Logos und Icons voraussetzen.

Gib vollständiges, zusammenhängendes HTML, CSS und optional JS zurück. Erfinde keine großen zusätzlichen Sektionen. Antworte ausschließlich als JSON-Objekt mit diesen Feldern: {"index.html":"vollständiges HTML","styles.css":"vollständiges CSS","script.js":"JavaScript oder leer","imageRegions":[{"id":"region-01","x":0.1,"y":0.2,"width":0.3,"height":0.4}]}. imageRegions muss ein Array mit allen erkannten Foto-/Produktbild-Ausschnitten sein oder [] wenn keine vorhanden sind. Kein Markdown.`;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const cors = corsHeaders(origin);

    if (request.method === "OPTIONS") {
      return new Response("ok", { headers: cors });
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "Methode nicht erlaubt." }, 405, cors);
    }

    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return jsonResponse(
        { error: "Diese Website ist für die KI-Funktion nicht freigeschaltet." },
        403,
        cors,
      );
    }

    if (!env.OPENAI_API_KEY) {
      return jsonResponse({ error: "OPENAI_API_KEY ist im Cloudflare Worker nicht hinterlegt." }, 500, cors);
    }

    try {
      const contentLength = Number(request.headers.get("Content-Length") || "0");
      if (contentLength > MAX_REQUEST_BYTES) {
        return jsonResponse({ error: "Die Anfrage ist zu groß. Bitte ein Bild unter 12 MB verwenden." }, 413, cors);
      }

      const body = await request.json() as { image?: unknown };
      const image = body.image;
      if (typeof image !== "string" || !image.startsWith("data:image/")) {
        return jsonResponse({ error: "Ungültiges Bild." }, 400, cors);
      }
      if (image.length > MAX_IMAGE_DATA_URL_LENGTH) {
        return jsonResponse({ error: "Das Bild ist zu groß. Bitte ein Bild unter 12 MB verwenden." }, 413, cors);
      }

      const openaiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + env.OPENAI_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          max_tokens: 16000,
          store: false,
          response_format: { type: "json_object" },
          messages: [{
            role: "user",
            content: [
              { type: "text", text: DESIGN_PROMPT },
              { type: "image_url", image_url: { url: image, detail: "high" } },
            ],
          }],
        }),
      });

      if (!openaiResponse.ok) {
        const detail = (await openaiResponse.text()).slice(0, 350);
        return jsonResponse(
          { error: "KI-Anfrage fehlgeschlagen (" + openaiResponse.status + "): " + detail },
          502,
          cors,
        );
      }

      const data = await openaiResponse.json() as {
        choices?: Array<{
          finish_reason?: string | null;
          message?: { content?: string | null };
        }>;
      };
      const choice = data.choices?.[0];
      const content = choice?.message?.content;
      if (choice?.finish_reason === "length") {
        return jsonResponse(
          {
            error: "Die KI-Antwort wurde wegen des Ausgabelimits abgeschnitten. Bitte erneut versuchen oder ein einfacheres Design verwenden.",
            finish_reason: choice.finish_reason,
          },
          502,
          cors,
        );
      }
      if (!content) {
        return jsonResponse({ error: "Leere KI-Antwort." }, 502, cors);
      }

      let output: Record<string, unknown>;
      try {
        output = JSON.parse(content) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "Die KI-Antwort enthält kein gültiges JSON." }, 502, cors);
      }

      if (typeof output["index.html"] !== "string" || typeof output["styles.css"] !== "string") {
        return jsonResponse({ error: "HTML/CSS fehlen." }, 502, cors);
      }

      const bundled = await bundleImages(
        output["index.html"],
        output["styles.css"],
      );

      return jsonResponse({
        files: {
          "index.html": bundled.html,
          "styles.css": bundled.css,
          "script.js": typeof output["script.js"] === "string" ? output["script.js"] : "",
        },
        assets: bundled.assets,
        assetWarnings: bundled.warnings,
        imageRegions: Array.isArray(output.imageRegions) ? output.imageRegions : [],
      }, 200, cors);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unbekannter Fehler";
      return jsonResponse({ error: message }, 400, cors);
    }
  },
};
