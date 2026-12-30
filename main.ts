import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { JSDOM } from "jsdom";
import { parseISO, formatISO } from "date-fns";

export interface WikiEvent {
  date: string;
  title: string;
  youtubeUrl: string;
  xUrl: string;
  relatedMembers: string[];
}

const tzOffsets: Record<string, string> = {
  JST: "+09:00",
  PDT: "-07:00",
  PST: "-08:00",
  EDT: "-04:00",
  EST: "-05:00",
  UTC: "+00:00",
};

export function parseDateFromTitle(
  text: string,
  fallbackDate: string,
  referenceDate: Date = new Date()
): { date: string; title: string } {
  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth() + 1;

  const matchTime = text.match(
    /^(\d{2}\/\d{2})\s+(\d{2}:\d{2})(?:\s*\(([^)]+)\))?\s*-\s*(?:\(([^)]+)\))?\s*(?:\*\d+)?\s*(.*)$/
  );
  const matchDateOnly = text.match(/^(\d{2}\/\d{2})\s*(?:-\s*\d{2}\/\d{2}\s*)?(.*)$/);

  if (matchTime) {
    const datePart = matchTime[1];
    const timePart = matchTime[2];
    const tz = matchTime[3] || matchTime[4] || "JST";
    const title = matchTime[5].trim();

    const parsedMonth = parseInt(datePart.substring(0, 2), 10);
    let year = currentYear;
    if (currentMonth >= 11 && parsedMonth <= 2) year = currentYear + 1;
    else if (currentMonth <= 2 && parsedMonth >= 11) year = currentYear - 1;

    const offset = tzOffsets[tz] || "+09:00";
    const formattedDate = datePart.replace("/", "-");
    const isoString = `${year}-${formattedDate}T${timePart}:00${offset}`;

    try {
      return { date: formatISO(parseISO(isoString)), title };
    } catch {
      return { date: isoString, title };
    }
  } else if (matchDateOnly) {
    const datePart = matchDateOnly[1];
    const title = matchDateOnly[2].trim();

    const parsedMonth = parseInt(datePart.substring(0, 2), 10);
    let year = currentYear;
    if (currentMonth >= 11 && parsedMonth <= 2) year = currentYear + 1;
    else if (currentMonth <= 2 && parsedMonth >= 11) year = currentYear - 1;

    const formattedDate = datePart.replace("/", "-");
    const isoString = `${year}-${formattedDate}T00:00:00+09:00`;

    try {
      return { date: formatISO(parseISO(isoString)), title };
    } catch {
      return { date: isoString, title };
    }
  } else {
    const tempDate = fallbackDate || "01/01";
    const parsedMonth = parseInt(tempDate.substring(0, 2), 10);
    let year = currentYear;
    if (currentMonth >= 11 && parsedMonth <= 2) year = currentYear + 1;
    else if (currentMonth <= 2 && parsedMonth >= 11) year = currentYear - 1;

    const formattedDate = tempDate.replace("/", "-");
    const isoString = `${year}-${formattedDate}T00:00:00+09:00`;
    try {
      return { date: formatISO(parseISO(isoString)), title: text };
    } catch {
      return { date: isoString, title: text };
    }
  }
}

export function parseEvents(htmlText: string, referenceDate: Date = new Date()): WikiEvent[] {
  const dom = new JSDOM(htmlText);
  const doc = dom.window.document;

  const h3Element = doc.getElementById("content_6");
  if (!h3Element) {
    throw new Error("h3 element with id 'content_6' not found");
  }

  let currentSection: Element | null = h3Element.parentElement;
  while (currentSection && !currentSection.classList.contains("wiki-section-1")) {
    currentSection = currentSection.parentElement;
  }

  if (!currentSection) {
    throw new Error("Parent wiki-section-1 not found");
  }

  const tables: WikiEvent[] = [];
  let currentDate = "";

  const elements: Element[] = [];
  let node: Element | null = currentSection;
  while (node) {
    const h3 = node.querySelector("h3");
    if (h3 && h3.getAttribute("id") !== "content_6") {
      break;
    }

    const h4 = node.querySelector("h4");
    if (h4) {
      const h4Id = h4.getAttribute("id");
      if (h4Id === "content_6_6" || h4.textContent?.includes("配信済み")) {
        break;
      }
    }

    const sectionTables = node.querySelectorAll("table");
    for (const table of Array.from(sectionTables)) {
      elements.push(table);
    }

    node = node.nextElementSibling;
  }

  for (const table of elements) {
    const td = table.querySelector("td");
    if (td && td.getAttribute("style")?.includes("background-color")) {
      const text = td.textContent?.trim() || "";
      if (/^\d{2}\/\d{2}$/.test(text)) {
        currentDate = text;
        continue;
      }
    }

    const thead = table.querySelector("thead");
    const tbody = table.querySelector("tbody");
    if (thead) {
      const th = thead.querySelector("th");
      const titleText = th ? th.textContent?.replace(/\s+/g, " ").trim() || "" : "";

      const subEventThs = tbody ? Array.from(tbody.querySelectorAll("th")) : [];
      const hasSubEvents =
        subEventThs.length > 0 &&
        subEventThs.some((subTh) => /\d{2}\/\d{2}/.test(subTh.textContent || ""));

      if (hasSubEvents && tbody) {
        const umbrellaTitle = titleText;

        let sharedXUrl = "";
        const sharedMembers: string[] = [];
        const allLinks = tbody.querySelectorAll("a");
        for (const link of Array.from(allLinks)) {
          const href = link.getAttribute("href") || "";
          const text = link.textContent?.trim() || "";
          if (href.includes("x.com/") || href.includes("twitter.com/")) {
            if (!sharedXUrl) {
              sharedXUrl = href;
            }
          } else if (href.includes("seesaawiki.jp/hololivetv/d/")) {
            if (text && !text.includes("wiki内ページ") && !sharedMembers.includes(text)) {
              sharedMembers.push(text);
            }
          }
        }

        for (const subTh of subEventThs) {
          const subText = subTh.textContent?.replace(/\s+/g, " ").trim() || "";
          if (!/\d{2}\/\d{2}/.test(subText)) continue;

          let subYoutubeUrl = "";
          const parentRow = subTh.parentElement;
          const nextRow = parentRow?.nextElementSibling;
          if (nextRow) {
            const thIndex = Array.from(parentRow.children).indexOf(subTh);
            const tds = nextRow.querySelectorAll("td");
            const matchingTd = tds[thIndex];
            if (matchingTd) {
              const tdLink = matchingTd.querySelector("a");
              if (tdLink) {
                const href = tdLink.getAttribute("href") || "";
                if (href.includes("youtube.com/watch") || href.includes("youtu.be")) {
                  subYoutubeUrl = href;
                }
              }
            }
          }

          const parsed = parseDateFromTitle(subText, currentDate, referenceDate);

          if (parsed.date) {
            const eventDate = new Date(parsed.date);
            if (eventDate < referenceDate) continue;
          }

          tables.push({
            date: parsed.date,
            title: `${umbrellaTitle} ${parsed.title}`.trim(),
            youtubeUrl: subYoutubeUrl,
            xUrl: sharedXUrl,
            relatedMembers: sharedMembers,
          });
        }
        continue;
      }

      let youtubeUrl = "";
      let xUrl = "";
      const relatedMembers: string[] = [];

      if (tbody) {
        const links = tbody.querySelectorAll("a");
        for (const link of Array.from(links)) {
          const href = link.getAttribute("href") || "";
          const text = link.textContent?.trim() || "";
          if (href.includes("youtube.com/watch") || href.includes("youtu.be")) {
            if (!youtubeUrl) {
              youtubeUrl = href;
            }
          } else if (href.includes("x.com/") || href.includes("twitter.com/")) {
            if (!xUrl) {
              xUrl = href;
            }
          } else if (href.includes("seesaawiki.jp/hololivetv/d/")) {
            if (text && !text.includes("wiki内ページ")) {
              relatedMembers.push(text);
            }
          }
        }
      }

      const parsed = parseDateFromTitle(titleText, currentDate, referenceDate);

      if (parsed.date) {
        const eventDate = new Date(parsed.date);
        if (eventDate < referenceDate) {
          continue;
        }
      }

      tables.push({
        date: parsed.date,
        title: parsed.title,
        youtubeUrl,
        xUrl,
        relatedMembers,
      });
    }
  }

  return tables;
}

export const app = new Hono();

app.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store, no-cache, must-revalidate");
});

app.get("/", (c) => c.text("Holo Wiki Scraper API. Go to /api/events"));

export const handleEvents = async (c: any) => {
  try {
    const res = await fetch("https://seesaawiki.jp/hololivetv/", {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
    });
    if (!res.ok) {
      return c.json({ error: `Failed to fetch wiki: ${res.status}` }, 500);
    }

    const arrayBuffer = await res.arrayBuffer();
    const decoder = new TextDecoder("euc-jp");
    const htmlText = decoder.decode(arrayBuffer);

    const events = parseEvents(htmlText);
    return c.json({ events });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
};

app.get("/api/events", handleEvents);
app.get("/api/events/", handleEvents);

const port = Number(process.env.PORT) || 38520;
const hostname = process.env.HOST || "127.0.0.1";

if (process.env.NODE_ENV !== "test") {
  serve({ fetch: app.fetch, port, hostname }, (info) => {
    console.log(`Listening on http://${hostname}:${info.port}`);
  });
}
