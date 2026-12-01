require('dotenv').config();
const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 5000;
const YT_BASE = 'https://www.googleapis.com/youtube/v3';
const API_KEY = process.env.YOUTUBE_API_KEY;

app.use(cors());
app.use(express.json());

// Convert ISO 8601 duration (e.g., PT3M45S) to mm:ss
function formatDuration(iso) {
  if (!iso) return '0:00';
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return '0:00';
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  const paddedSec = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${paddedSec}`;
  }
  return `${minutes}:${paddedSec}`;
}

async function fetchYouTube(endpoint, params) {
  if (!API_KEY) {
    throw new Error('Missing YOUTUBE_API_KEY in server/.env');
  }
  const url = new URL(`${YT_BASE}/${endpoint}`);
  url.searchParams.set('key', API_KEY);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  });

  const res = await fetch(url.toString());
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || 'YouTube API request failed');
  }
  return data;
}

// Search endpoint supporting: song | album | artist
app.get('/api/search', async (req, res) => {
  try {
    const { q, type = 'song' } = req.query;
    if (!q || !q.trim()) {
      return res.status(400).json({ error: 'Search query "q" is required' });
    }

    if (type === 'song') {
      const searchData = await fetchYouTube('search', {
        part: 'snippet',
        q: `${q} audio`,
        type: 'video',
        videoCategoryId: '10', // Music category
        maxResults: 20,
      });

      const videoIds = searchData.items.map((item) => item.id.videoId).join(',');
      if (!videoIds) return res.json({ type: 'song', items: [] });

      const detailsData = await fetchYouTube('videos', {
        part: 'snippet,contentDetails',
        id: videoIds,
      });

      const items = detailsData.items.map((v) => ({
        id: v.id,
        kind: 'song',
        title: v.snippet.title,
        artist: v.snippet.channelTitle.replace(' - Topic', ''),
        channelId: v.snippet.channelId,
        thumbnail:
          v.snippet.thumbnails.high?.url ||
          v.snippet.thumbnails.medium?.url ||
          v.snippet.thumbnails.default?.url,
        duration: formatDuration(v.contentDetails.duration),
      }));

      return res.json({ type: 'song', items });
    }

    if (type === 'album') {
      const searchData = await fetchYouTube('search', {
        part: 'snippet',
        q: `${q} full album`,
        type: 'playlist',
        maxResults: 16,
      });

      const items = searchData.items.map((p) => ({
        id: p.id.playlistId,
        kind: 'album',
        title: p.snippet.title,
        artist: p.snippet.channelTitle.replace(' - Topic', ''),
        thumbnail:
          p.snippet.thumbnails.high?.url ||
          p.snippet.thumbnails.medium?.url ||
          p.snippet.thumbnails.default?.url,
      }));

      return res.json({ type: 'album', items });
    }

    if (type === 'artist') {
      const searchData = await fetchYouTube('search', {
        part: 'snippet',
        q,
        type: 'channel',
        maxResults: 12,
      });

      const items = searchData.items.map((c) => ({
        id: c.id.channelId,
        kind: 'artist',
        title: c.snippet.title.replace(' - Topic', ''),
        description: c.snippet.description,
        thumbnail:
          c.snippet.thumbnails.high?.url ||
          c.snippet.thumbnails.medium?.url ||
          c.snippet.thumbnails.default?.url,
      }));

      return res.json({ type: 'artist', items });
    }

    return res.status(400).json({ error: 'Invalid search type' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fetch all tracks inside an album (YouTube playlist)
app.get('/api/album/:playlistId', async (req, res) => {
  try {
    const { playlistId } = req.params;
    const listData = await fetchYouTube('playlistItems', {
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: 30,
    });

    const videoIds = listData.items
      .map((item) => item.contentDetails?.videoId)
      .filter(Boolean)
      .join(',');

    if (!videoIds) return res.json({ items: [] });

    const detailsData = await fetchYouTube('videos', {
      part: 'snippet,contentDetails',
      id: videoIds,
    });

    const items = detailsData.items.map((v) => ({
      id: v.id,
      kind: 'song',
      title: v.snippet.title,
      artist: v.snippet.channelTitle.replace(' - Topic', ''),
      channelId: v.snippet.channelId,
      thumbnail:
        v.snippet.thumbnails.high?.url ||
        v.snippet.thumbnails.medium?.url ||
        v.snippet.thumbnails.default?.url,
      duration: formatDuration(v.contentDetails.duration),
    }));

    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fetch top tracks for an artist (YouTube channel)
app.get('/api/artist/:channelId', async (req, res) => {
  try {
    const { channelId } = req.params;
    const searchData = await fetchYouTube('search', {
      part: 'snippet',
      channelId,
      type: 'video',
      order: 'viewCount',
      maxResults: 20,
    });

    const videoIds = searchData.items.map((item) => item.id.videoId).join(',');
    if (!videoIds) return res.json({ items: [] });

    const detailsData = await fetchYouTube('videos', {
      part: 'snippet,contentDetails',
      id: videoIds,
    });

    const items = detailsData.items.map((v) => ({
      id: v.id,
      kind: 'song',
      title: v.snippet.title,
      artist: v.snippet.channelTitle.replace(' - Topic', ''),
      channelId: v.snippet.channelId,
      thumbnail:
        v.snippet.thumbnails.high?.url ||
        v.snippet.thumbnails.medium?.url ||
        v.snippet.thumbnails.default?.url,
      duration: formatDuration(v.contentDetails.duration),
    }));

    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`MUI Music API running on http://localhost:${PORT}`);
});