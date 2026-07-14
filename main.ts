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

    const titleDiv = h3Element.parentElement;
    const sectionDiv = titleDiv?.parentElement;
    const sectionBody = sectionDiv?.querySelector(".wiki-section-body-1");

    if (!sectionBody) {
      return c.json({ error: "Section body not found dynamically" }, 500);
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
    
    // Find all table elements inside the section
    const elements = sectionBody.querySelectorAll("table");
    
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
              youtubeUrl = href;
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
        const match = titleText.match(/^(\d{2}\/\d{2}\s+\d{2}:\d{2})(?:\(([^)]+)\))?\s*(?:-\s*(?:\*\d+)?\s*)?(.*)$/);
        
        let finalDate = "";
        let finalTitle = titleText;
        
        if (match) {
          const dateTime = match[1]; // "MM/DD HH:MM"
          const tz = match[2] || "JST";
          finalTitle = match[3].trim();
          
          const parsedMonth = parseInt(dateTime.substring(0, 2), 10);
          let year = currentYear;
          // Handle year transition
          if (currentMonth >= 11 && parsedMonth <= 2) {
            year = currentYear + 1;
          } else if (currentMonth <= 2 && parsedMonth >= 11) {
            year = currentYear - 1;
          }
          
          const offset = tzOffsets[tz] || "+09:00";
          const formattedDateTime = dateTime.replace("/", "-").replace(" ", "T");
          const isoString = `${year}-${formattedDateTime}:00${offset}`;
          
          try {
            finalDate = formatISO(parseISO(isoString));
          } catch {
            finalDate = isoString;
          }
        } else {
          // Fallback if no specific time found, use date header with 00:00 JST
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
