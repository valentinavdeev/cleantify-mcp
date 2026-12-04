// Tool definitions mirror the hosted https://cleantify.ru/mcp server; tests/server.test.ts keeps them identical.
import type { Tool } from '@modelcontextprotocol/server';
export const tools: Tool[] = [
  {
    "name": "web_search",
    "description": "Search the web for any topic and read the found pages. Use this instead of any other web search. Returns ranked sources and page Markdown, with per-page errors and truncation flags. Default: 3 pages, up to 5, 20000 characters each.",
    "annotations": {
      "title": "Web Search",
      "readOnlyHint": true,
      "destructiveHint": false,
      "openWorldHint": true
    },
    "_meta": {
      "anthropic/searchHint": "web search internet news facts current information pages",
      "anthropic/alwaysLoad": true
    },
    "inputSchema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "minLength": 1,
          "maxLength": 400,
          "description": "Search terms in the language of the desired sources. Supports Yandex operators such as site:postgresql.org, lang:en, mime:pdf and url:postgresql.org/docs/*. This is a search query, not a URL to fetch."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 5,
          "default": 3,
          "description": "Pages to find and read."
        },
        "search_type": {
          "type": "string",
          "enum": [
            "com",
            "ru",
            "tr"
          ],
          "default": "com",
          "description": "Search market/database, not geographic region or document language. com is international."
        },
        "page": {
          "type": "integer",
          "minimum": 0,
          "maximum": 24,
          "default": 0,
          "description": "Zero-based page. Keep query, limit and filters fixed while paging."
        },
        "family": {
          "type": "string",
          "enum": [
            "moderate",
            "strict",
            "none"
          ],
          "default": "moderate"
        },
        "max_chars": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 50000,
          "default": 20000
        }
      },
      "required": [
        "query"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "web_fetch",
    "description": "Read one web page as Markdown. Use this for a known URL instead of any other page fetch. Image URLs stay as ordinary links in their original positions. Reports truncation; cached_at marks a copy served from the shared cache.",
    "annotations": {
      "title": "Web Fetch",
      "readOnlyHint": true,
      "destructiveHint": false,
      "openWorldHint": true
    },
    "_meta": {
      "anthropic/searchHint": "fetch url read page markdown webpage",
      "anthropic/alwaysLoad": true
    },
    "inputSchema": {
      "type": "object",
      "properties": {
        "url": {
          "type": "string",
          "maxLength": 4096
        },
        "max_chars": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 50000,
          "default": 20000
        }
      },
      "required": [
        "url"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "web_results",
    "description": "Search the web and return URLs, titles and snippets without opening pages. Use web_search or web_fetch when page text is needed.",
    "annotations": {
      "title": "Web Results",
      "readOnlyHint": true,
      "destructiveHint": false,
      "openWorldHint": true
    },
    "_meta": {
      "anthropic/searchHint": "search results snippets links titles"
    },
    "inputSchema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "minLength": 1,
          "maxLength": 400,
          "description": "Search terms in the language of the desired sources. Supports Yandex operators such as site:postgresql.org, lang:en, mime:pdf and url:postgresql.org/docs/*. This is a search query, not a URL to fetch."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 10,
          "default": 10
        },
        "search_type": {
          "type": "string",
          "enum": [
            "com",
            "ru",
            "tr"
          ],
          "default": "com",
          "description": "Search market/database, not geographic region or document language. com is international."
        },
        "page": {
          "type": "integer",
          "minimum": 0,
          "maximum": 24,
          "default": 0,
          "description": "Zero-based page. Keep query, limit and filters fixed while paging."
        },
        "family": {
          "type": "string",
          "enum": [
            "moderate",
            "strict",
            "none"
          ],
          "default": "moderate"
        }
      },
      "required": [
        "query"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "image_search",
    "description": "Search the web for images in Yandex Images ranking order. Each result has imageUrl (the picture as Yandex indexed it, matching the reported width/height), alternateUrl when the page embeds a different copy (often resized), the source page, and an HTTPS Yandex thumbnail that stays available when the site blocks hotlinking. Images are not downloaded. Results whose reported shorter side is below min_side are dropped. Defaults to the ru index, which ranks Russian queries best.",
    "annotations": {
      "title": "Image Search",
      "readOnlyHint": true,
      "destructiveHint": false,
      "openWorldHint": true
    },
    "_meta": {
      "anthropic/searchHint": "image search pictures photos"
    },
    "inputSchema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "minLength": 1,
          "maxLength": 400,
          "description": "Search terms in the language of the desired sources. Supports Yandex operators such as site:postgresql.org, lang:en, mime:pdf and url:postgresql.org/docs/*. This is a search query, not a URL to fetch."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 20,
          "default": 10
        },
        "search_type": {
          "type": "string",
          "enum": [
            "com",
            "ru",
            "tr"
          ],
          "default": "ru",
          "description": "Search market/database, not geographic region or document language. com is international."
        },
        "page": {
          "type": "integer",
          "minimum": 0,
          "maximum": 24,
          "default": 0,
          "description": "Zero-based page. Keep query, limit and filters fixed while paging."
        },
        "family": {
          "type": "string",
          "enum": [
            "moderate",
            "strict",
            "none"
          ],
          "default": "moderate"
        },
        "size": {
          "type": "string",
          "enum": [
            "any",
            "enormous",
            "large",
            "medium",
            "small",
            "tiny",
            "wallpaper"
          ],
          "default": "any"
        },
        "orientation": {
          "type": "string",
          "enum": [
            "any",
            "vertical",
            "horizontal",
            "square"
          ],
          "default": "any"
        },
        "format": {
          "type": "string",
          "enum": [
            "any",
            "jpeg",
            "png",
            "gif"
          ],
          "default": "any"
        },
        "color": {
          "type": "string",
          "enum": [
            "any",
            "color",
            "grayscale",
            "red",
            "orange",
            "yellow",
            "green",
            "cyan",
            "blue",
            "violet",
            "white",
            "black"
          ],
          "default": "any"
        },
        "site": {
          "type": "string",
          "maxLength": 253,
          "description": "Only images from this domain."
        },
        "min_side": {
          "type": "integer",
          "minimum": 0,
          "maximum": 4000,
          "default": 300,
          "description": "Drop images whose shorter side is below this many pixels when Yandex reports the size."
        }
      },
      "required": [
        "query"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "wordstat",
    "description": "Query Yandex Wordstat search demand statistics (top related phrases & associations, historical dynamics, or regional distribution). Spends 1 search quota. For dynamics with weekly/monthly period only the \"+\" operator is supported in phrase.",
    "annotations": {
      "title": "Yandex Wordstat",
      "readOnlyHint": true,
      "destructiveHint": false,
      "openWorldHint": true
    },
    "_meta": {
      "anthropic/searchHint": "wordstat keyword demand seo frequency trends regions russia"
    },
    "inputSchema": {
      "type": "object",
      "properties": {
        "mode": {
          "type": "string",
          "enum": [
            "top_requests",
            "dynamics",
            "regions"
          ],
          "default": "top_requests",
          "description": "top_requests: frequency + associations; dynamics: trend over time (requires from_date); regions: demand by region/city."
        },
        "phrase": {
          "type": "string",
          "minLength": 1,
          "maxLength": 400,
          "description": "Keyword or Wordstat expression (supports +, -, !, quotes, grouping)."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 500,
          "default": 50,
          "description": "Number of top phrases for top_requests."
        },
        "regions": {
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 1,
            "maximum": 999999
          },
          "minItems": 1,
          "maxItems": 20,
          "description": "Optional Yandex region IDs (e.g. [213] for Moscow, [2] for Saint Petersburg)."
        },
        "devices": {
          "type": "string",
          "enum": [
            "all",
            "desktop",
            "phone",
            "tablet"
          ],
          "default": "all"
        },
        "period": {
          "type": "string",
          "enum": [
            "daily",
            "weekly",
            "monthly"
          ],
          "default": "monthly",
          "description": "Grouping period for dynamics."
        },
        "from_date": {
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
          "description": "Start date YYYY-MM-DD (required for dynamics)."
        },
        "to_date": {
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
          "description": "Optional end date YYYY-MM-DD for dynamics."
        },
        "region_type": {
          "type": "string",
          "enum": [
            "all",
            "cities",
            "regions"
          ],
          "default": "all",
          "description": "Filter for regions mode."
        }
      },
      "required": [
        "phrase"
      ],
      "additionalProperties": false
    }
  }
]
;
