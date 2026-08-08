import { Hono } from "https://deno.land/x/hono@v4.3.11/mod.ts";
import { DOMParser } from "https://deno.land/x/deno_dom@v0.1.45/deno-dom-wasm.ts";
import { parseISO, formatISO } from "npm:date-fns";

const app = new Hono();

app.get("/", (c) => c.text("Holo Wiki Scraper API. Go to /api/events"));

app.get("/api/events", async (c) => {
  try {
    const res = await fetch("https://seesaawiki.jp/hololivetv/");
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
    
    const tables = [];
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

    const elements = [];
    let node = currentSection;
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

        // Extract date, time and timezone from titleText
        // Pattern A: E.g., "07/24 10:00-(JST) Title" or "06/28 11:00(JST)- Title"
        const matchTime = titleText.match(/^(\d{2}\/\d{2})\s+(\d{2}:\d{2})(?:\s*\(([^)]+)\))?\s*-\s*(?:\(([^)]+)\))?\s*(?:\*\d+)?\s*(.*)$/);
        
        // Pattern B: E.g., "07/23 正式リリース" or "07/20 - 07/25 Title"
        const matchDateOnly = titleText.match(/^(\d{2}\/\d{2})\s*(?:-\s*\d{2}\/\d{2}\s*)?(.*)$/);
        
        let finalDate = "";
        let finalTitle = titleText;
        
        if (matchTime) {
          const datePart = matchTime[1]; // "MM/DD"
          const timePart = matchTime[2]; // "HH:MM"
          const tz = matchTime[3] || matchTime[4] || "JST";
          finalTitle = matchTime[5].trim();
          
          const parsedMonth = parseInt(datePart.substring(0, 2), 10);
          let year = currentYear;
          if (currentMonth >= 11 && parsedMonth <= 2) {
            year = currentYear + 1;
          } else if (currentMonth <= 2 && parsedMonth >= 11) {
            year = currentYear - 1;
          }
          
          const offset = tzOffsets[tz] || "+09:00";
          const formattedDate = datePart.replace("/", "-");
          const isoString = `${year}-${formattedDate}T${timePart}:00${offset}`;
          
          try {
            finalDate = formatISO(parseISO(isoString));
          } catch {
            finalDate = isoString;
          }
        } else if (matchDateOnly) {
          const datePart = matchDateOnly[1]; // "MM/DD"
          finalTitle = matchDateOnly[2].trim();
          
          const parsedMonth = parseInt(datePart.substring(0, 2), 10);
          let year = currentYear;
          if (currentMonth >= 11 && parsedMonth <= 2) {
            year = currentYear + 1;
          } else if (currentMonth <= 2 && parsedMonth >= 11) {
            year = currentYear - 1;
          }
          
          const formattedDate = datePart.replace("/", "-");
          const isoString = `${year}-${formattedDate}T00:00:00+09:00`;
          
          try {
            finalDate = formatISO(parseISO(isoString));
          } catch {
            finalDate = isoString;
          }
        } else {
          // Fallback if no date/time found in title, use date header with 00:00 JST
          let tempDate = currentDate || "01/01";
          const parsedMonth = parseInt(tempDate.substring(0, 2), 10);
          let year = currentYear;
          if (currentMonth >= 11 && parsedMonth <= 2) {
            year = currentYear + 1;
          } else if (currentMonth <= 2 && parsedMonth >= 11) {
            year = currentYear - 1;
          }
          
          const formattedDate = tempDate.replace("/", "-");
          const isoString = `${year}-${formattedDate}T00:00:00+09:00`;
          try {
            finalDate = formatISO(parseISO(isoString));
          } catch {
            finalDate = isoString;
          }
        }
        // Skip past events
        if (finalDate) {
          const eventDate = new Date(finalDate);
          if (eventDate < now) {
            continue;
          }
        }

        tables.push({
          date: finalDate,
          title: finalTitle,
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

Deno.serve(app.fetch);
