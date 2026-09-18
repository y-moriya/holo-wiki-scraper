import { Hono } from "https://deno.land/x/hono@v4.3.11/mod.ts";
import { DOMParser } from "https://deno.land/x/deno_dom@v0.1.45/deno-dom-wasm.ts";
import { parseISO, formatISO } from "npm:date-fns";

const app = new Hono();

app.get("/", (c) => c.text("Holo Wiki Scraper API. Go to /api/events"));

app.get("/api/events", async (c) => {
  try {
    const res = await fetch("https://seesaawiki.jp/hololivetv/", {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept":
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
    });
    if (!res.ok) {
      return c.json({ error: `Failed to fetch wiki: ${res.status}` }, 500);
    }
    
    const arrayBuffer = await res.arrayBuffer();
    // Deno handles EUC-JP natively using TextDecoder
    const decoder = new TextDecoder("euc-jp");
    const htmlText = decoder.decode(arrayBuffer);
    
    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    if (!doc) {
      return c.json({ error: "Failed to parse HTML" }, 500);
    }
    
    const h3Element = doc.getElementById("content_6");
    if (!h3Element) {
      return c.json({ error: "h3 element with id 'content_6' not found" }, 500);
    }

    // Find the parent wiki-section-1 containing the h3
    let currentSection = h3Element.parentElement;
    while (currentSection && !currentSection.classList.contains("wiki-section-1")) {
      currentSection = currentSection.parentElement;
    }

    if (!currentSection) {
      return c.json({ error: "Parent wiki-section-1 not found" }, 500);
    }
    
    const tables: any[] = [];
    let currentDate = "";
    
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1; // 1-indexed
    
    const tzOffsets: Record<string, string> = {
      JST: "+09:00",
      PDT: "-07:00",
      PST: "-08:00",
      EDT: "-04:00",
      EST: "-05:00",
      UTC: "+00:00",
    };

    // Helper: parse date/time from a title text, return { date, title }
    function parseDateFromTitle(text: string, fallbackDate: string): { date: string; title: string } {
      // Pattern A: "08/22 19:00-(JST) Title" or "08/22 19:00- Title"
      const matchTime = text.match(/^(\d{2}\/\d{2})\s+(\d{2}:\d{2})(?:\s*\(([^)]+)\))?\s*-\s*(?:\(([^)]+)\))?\s*(?:\*\d+)?\s*(.*)$/);
      
      // Pattern B: "08/23 Title" or "08/20 - 08/25 Title"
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
        // Fallback: use fallbackDate with 00:00 JST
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

    // Collect table elements from sibling sections
    const elements: any[] = [];
    let node: any = currentSection;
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
      for (const table of sectionTables) {
        elements.push(table);
      }

      node = node.nextElementSibling;
    }
    
    for (const table of elements) {
      const td = table.querySelector("td");
      // Check if it's a date header table
      if (td && td.getAttribute("style")?.includes("background-color")) {
        const text = td.textContent?.trim() || "";
        if (/^\d{2}\/\d{2}$/.test(text)) {
          currentDate = text;
          continue;
        }
      }
      
      // Check if it's a detail table
      const thead = table.querySelector("thead");
      const tbody = table.querySelector("tbody");
      if (thead) {
        const th = thead.querySelector("th");
        const titleText = th ? th.textContent?.replace(/\s+/g, " ").trim() : "";

        // Check for nested multi-event tables (e.g., ホロライブ甲子園2026)
        // These have sub-event th elements inside tbody with dates
        const subEventThs = tbody ? Array.from(tbody.querySelectorAll("th")) : [];
        const hasSubEvents = subEventThs.length > 0 &&
          subEventThs.some((subTh: any) =>
            /\d{2}\/\d{2}/.test(subTh.textContent || "")
          );

        if (hasSubEvents && tbody) {
          // Multi-event table: emit each sub-event separately
          const umbrellaTitle = titleText;

          // Collect shared links (X URL and wiki members) from tbody
          let sharedXUrl = "";
          const sharedMembers: string[] = [];
          const allLinks = tbody.querySelectorAll("a");
          for (const link of allLinks) {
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
            const subText = (subTh as any).textContent?.replace(/\s+/g, " ").trim() || "";
            if (!/\d{2}\/\d{2}/.test(subText)) continue;

            // Find YouTube URL in the next row (adjacent td after th row)
            let subYoutubeUrl = "";
            const parentRow = (subTh as any).parentElement;
            const nextRow = parentRow?.nextElementSibling;
            if (nextRow) {
              // Get the index of this th within its row to find the matching td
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

            // Parse date/time from sub-event text
            const parsed = parseDateFromTitle(subText, currentDate);

            // Skip past events
            if (parsed.date) {
              const eventDate = new Date(parsed.date);
              if (eventDate < now) continue;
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

        // Standard single-event table
        let youtubeUrl = "";
        let xUrl = "";
        const relatedMembers: string[] = [];
        
        if (tbody) {
          const links = tbody.querySelectorAll("a");
          for (const link of links) {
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

        // Parse date/time from title
        const parsed = parseDateFromTitle(titleText, currentDate);

        // Skip past events
        if (parsed.date) {
          const eventDate = new Date(parsed.date);
          if (eventDate < now) {
            continue;
          }
        }

        tables.push({
          date: parsed.date,
          title: parsed.title,
          youtubeUrl: youtubeUrl,
          xUrl: xUrl,
          relatedMembers: relatedMembers
        });
      }
    }
    
    return c.json({ events: tables });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

const port = Number(Deno.env.get("PORT")) || 38520;
Deno.serve({ port }, app.fetch);
