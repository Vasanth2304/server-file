import express from 'express';
import fetch from 'node-fetch';
import bodyParser from 'body-parser';
import cors from 'cors';
import axios from "axios";
import * as cheerio from "cheerio";

const app = express();

// Enable CORS for all origins (for development)
app.use(cors());

// Parse JSON bodies
app.use(bodyParser.json());

const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbx133RVct99ZxF8rR2UoCWn61V6rzU22tyGp2hv77gv42aetkGtASAc3ob8AkHH6VKa0g/exec";

// POST route to send feedback
app.post('/send-feedback', async (req, res) => {
  try {
    const response = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body)
    });

    const text = await response.text();
    res.send(text);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: err.toString() });
  }
});

// GET route for testing
app.get('/', (req, res) => {
  res.send({ status: "ok", message: "Server is running!" });
});


let cachedData = null;
async function scrapeNutritionData() {
  const url = "https://www.teapiocalounge.com/nutritional-information/";
  const response = await fetch(url);
  const html = await response.text();
  const $ = cheerio.load(html);

  const data = {};

  $(".entry-content table").each((i, table) => {
    const sectionTitle = $(table).prev("h2, h3, h4").first().text().trim() || `Section ${i + 1}`;
    const headers = [];
    const items = {};

    $(table)
      .find("tr:first-child th, tr:first-child td")
      .each((i, th) => headers.push($(th).text().trim()));

    $(table)
      .find("tr")
      .slice(1)
      .each((i, row) => {
        const cols = $(row).find("td");
        if (cols.length === 0) return;

        const itemName = $(cols[0]).text().trim();
        if (!itemName) return;

        const nutrition = {};
        cols.slice(1).each((j, col) => {
          const key = headers[j + 1] || `Column${j + 1}`;
          nutrition[key] = $(col).text().trim();
        });

        items[itemName] = nutrition;
      });

    data[sectionTitle] = items;
  });

  cachedData = data;
  return data;
}

app.get("/api/nutrition", async (req, res) => {
  try {
    // If ?item= is provided, return only that item
    const itemQuery = req.query.item?.toLowerCase();

    if (!cachedData) {
      console.log("Fetching fresh nutrition data...");
      await scrapeNutritionData();
    }

    if (itemQuery) {
      // Flatten all sections into one map
      const allItems = Object.values(cachedData).reduce((acc, section) => ({ ...acc, ...section }), {});
      const matchKey = Object.keys(allItems).find(k => k.toLowerCase() === itemQuery);

      if (!matchKey) {
        return res.status(404).json({
          success: false,
          message: `Item '${req.query.item}' not found`,
        });
      }

      return res.json({
        success: true,
        item: matchKey,
        data: allItems[matchKey],
      });
    }

    // Otherwise return full list
    res.json({
      success: true,
      data: cachedData,
    });
  } catch (err) {
    console.error("Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Proxy server running at http://localhost:${PORT}`);
});