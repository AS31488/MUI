'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Search,
  Music,
  Disc,
  Mic2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  Heart,
  Plus,
  Trash2,
  ArrowLeft,
  Radio,
} from 'lucide-react';

const API_URL = '';

function formatSeconds(sec) {
  if (!sec || Number.isNaN(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function MusicStreamer() {
  // Search & navigation state
  const [view, setView] = useState('search'); // 'search' | 'favorites' | 'detail'
  const [searchType, setSearchType] = useState('song'); // 'song' | 'album' | 'artist'
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [detailHeader, setDetailHeader] = useState(null);
  const [detailTracks, setDetailTracks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Queue & playback state
  const [queue, setQueue] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(80);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState('off'); // 'off' | 'all' | 'one'
  const [favorites, setFavorites] = useState([]);

  // Refs for YouTube IFrame Player API
  const playerRef = useRef(null);
  const playerReadyRef = useRef(false);
  const queueRef = useRef(queue);
  const indexRef = useRef(currentIndex);
  const repeatRef = useRef(repeatMode);
  const shuffleRef = useRef(shuffle);

  useEffect(() => {
    queueRef.current = queue;
    indexRef.current = currentIndex;
    repeatRef.current = repeatMode;
    shuffleRef.current = shuffle;
  }, [queue, currentIndex, repeatMode, shuffle]);

  // Load saved favorites from localStorage
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('mui_favorites') || '[]');
      setFavorites(saved);
    } catch {
      setFavorites([]);
    }
  }, []);

  const toggleFavorite = (track) => {
    setFavorites((prev) => {
      const exists = prev.some((t) => t.id === track.id);
      const updated = exists ? prev.filter((t) => t.id !== track.id) : [track, ...prev];
      localStorage.setItem('mui_favorites', JSON.stringify(updated));
      return updated;
    });
  };

  // Initialize official YouTube IFrame Player API
  useEffect(() => {
    const initPlayer = () => {
      if (playerRef.current || !window.YT?.Player) return;
      playerRef.current = new window.YT.Player('yt-audio-player', {
        height: '200',
        width: '200',
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          modestbranding: 1,
          rel: 0,
        },
        events: {
          onReady: (e) => {
            playerReadyRef.current = true;
            e.target.setVolume(volume);
          },
          onStateChange: (e) => {
            if (e.data === window.YT.PlayerState.PLAYING) {
              setIsPlaying(true);
              setDuration(e.target.getDuration() || 0);
            } else if (e.data === window.YT.PlayerState.PAUSED) {
              setIsPlaying(false);
            } else if (e.data === window.YT.PlayerState.ENDED) {
              handleTrackEnded();
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      initPlayer();
    } else {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.body.appendChild(tag);
      window.onYouTubeIframeAPIReady = initPlayer;
    }
  }, []);

  // Poll playback progress for scrubber
  useEffect(() => {
    const interval = setInterval(() => {
      if (playerReadyRef.current && playerRef.current && isPlaying) {
        setCurrentTime(playerRef.current.getCurrentTime() || 0);
        setDuration(playerRef.current.getDuration() || 0);
      }
    }, 500);
    return () => clearInterval(interval);
  }, [isPlaying]);

  const loadVideoByIndex = (idx, list = queueRef.current) => {
    if (idx < 0 || idx >= list.length) return;
    setCurrentIndex(idx);
    setCurrentTime(0);
    const track = list[idx];
    if (playerReadyRef.current && playerRef.current?.loadVideoById) {
      playerRef.current.loadVideoById(track.id);
    }
  };

  const handleTrackEnded = () => {
    const list = queueRef.current;
    const idx = indexRef.current;
    if (!list.length) return;

    if (repeatRef.current === 'one') {
      playerRef.current?.seekTo(0);
      playerRef.current?.playVideo();
      return;
    }

    if (shuffleRef.current && list.length > 1) {
      let nextIdx = idx;
      while (nextIdx === idx) {
        nextIdx = Math.floor(Math.random() * list.length);
      }
      loadVideoByIndex(nextIdx, list);
      return;
    }

    if (idx + 1 < list.length) {
      loadVideoByIndex(idx + 1, list);
    } else if (repeatRef.current === 'all') {
      loadVideoByIndex(0, list);
    } else {
      setIsPlaying(false);
    }
  };

  // Search handler
  const handleSearch = async (e, overrideType = searchType) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError('');
    setView('search');

    try {
      const res = await fetch(
        `${API_URL}/api/search?q=${encodeURIComponent(query)}&type=${overrideType}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search failed');
      setResults(data.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Open Album or Artist detail view
  const openCollection = async (item) => {
    setLoading(true);
    setError('');
    setDetailHeader(item);
    setView('detail');

    try {
      const endpoint =
        item.kind === 'album'
          ? `${API_URL}/api/album/${item.id}`
          : `${API_URL}/api/artist/${item.id}`;
      const res = await fetch(endpoint);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load tracks');
      setDetailTracks(data.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Queue actions
  const playTrackNow = (track, contextList = null) => {
    if (contextList) {
      const idx = contextList.findIndex((t) => t.id === track.id);
      setQueue(contextList);
      loadVideoByIndex(idx >= 0 ? idx : 0, contextList);
      return;
    }

    const existingIdx = queue.findIndex((t) => t.id === track.id);
    if (existingIdx >= 0) {
      loadVideoByIndex(existingIdx, queue);
    } else {
      const updated = [...queue, track];
      setQueue(updated);
      loadVideoByIndex(updated.length - 1, updated);
    }
  };

  const addToQueue = (track) => {
    if (!queue.some((t) => t.id === track.id)) {
      const updated = [...queue, track];
      setQueue(updated);
      if (currentIndex === -1) {
        loadVideoByIndex(0, updated);
      }
    }
  };

  const removeFromQueue = (idx) => {
    const updated = queue.filter((_, i) => i !== idx);
    setQueue(updated);
    if (idx === currentIndex) {
      if (updated.length > 0) {
        loadVideoByIndex(Math.min(idx, updated.length - 1), updated);
      } else {
        setCurrentIndex(-1);
        playerRef.current?.stopVideo();
        setIsPlaying(false);
      }
    } else if (idx < currentIndex) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  // Transport controls
  const togglePlay = () => {
    if (!playerReadyRef.current || currentIndex === -1) return;
    if (isPlaying) {
      playerRef.current.pauseVideo();
    } else {
      playerRef.current.playVideo();
    }
  };

  const handleSeek = (e) => {
    const newTime = Number(e.target.value);
    setCurrentTime(newTime);
    playerRef.current?.seekTo(newTime, true);
  };

  const handleVolume = (e) => {
    const val = Number(e.target.value);
    setVolume(val);
    setIsMuted(val === 0);
    playerRef.current?.setVolume(val);
  };

  const toggleMute = () => {
    if (!playerReadyRef.current) return;
    if (isMuted) {
      playerRef.current.unMute();
      playerRef.current.setVolume(volume || 50);
      setIsMuted(false);
    } else {
      playerRef.current.mute();
      setIsMuted(true);
    }
  };

  const cycleRepeat = () => {
    setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'));
  };

  const currentTrack = currentIndex >= 0 ? queue[currentIndex] : null;

  const renderTrackList = (tracks) => (
    <div className="track-list">
      {tracks.map((track) => {
        const active = currentTrack?.id === track.id;
        const isFav = favorites.some((f) => f.id === track.id);
        return (
          <div key={track.id} className={`track-row ${active ? 'playing' : ''}`}>
            <img src={track.thumbnail} alt={track.title} className="track-thumb" />
            <div style={{ overflow: 'hidden' }}>
              <div className="truncate" style={{ fontWeight: 600 }}>
                {track.title}
              </div>
              <div className="truncate" style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
                {track.artist}
              </div>
            </div>
            <span style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>{track.duration}</span>
            <button
              className={`icon-btn ${isFav ? 'active' : ''}`}
              title="Favorite"
              onClick={() => toggleFavorite(track)}
            >
              <Heart size={18} fill={isFav ? 'currentColor' : 'none'} />
            </button>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                className="icon-btn"
                title="Add to Queue"
                onClick={() => addToQueue(track)}
              >
                <Plus size={18} />
              </button>
              <button
                className="icon-btn active"
                title="Play Audio"
                onClick={() => playTrackNow(track, tracks)}
              >
                <Play size={18} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="app-shell">
      <div className="workspace">
        {/* Left Navigation Sidebar */}
        <aside className="sidebar">
          <div className="brand">
            <Radio size={24} />
            <span>MUI Audio</span>
          </div>

          <button
            className={`nav-btn ${view === 'search' ? 'active' : ''}`}
            onClick={() => setView('search')}
          >
            <Search size={18} /> Discover & Search
          </button>

          <button
            className={`nav-btn ${view === 'favorites' ? 'active' : ''}`}
            onClick={() => setView('favorites')}
          >
            <Heart size={18} /> Liked Songs ({favorites.length})
          </button>
        </aside>

        {/* Center Main Content */}
        <main className="main-view">
          <div className="search-header">
            <form className="search-bar" onSubmit={(e) => handleSearch(e, searchType)}>
              <input
                className="search-input"
                placeholder={`Search ${searchType}s...`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button type="submit" className="btn-primary">
                <Search size={18} /> Search
              </button>
            </form>

            <div className="filter-tabs">
              {[
                { id: 'song', label: 'Songs', Icon: Music },
                { id: 'album', label: 'Albums', Icon: Disc },
                { id: 'artist', label: 'Artists', Icon: Mic2 },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  className={`chip ${searchType === id && view === 'search' ? 'active' : ''}`}
                  onClick={() => {
                    setSearchType(id);
                    if (query.trim()) handleSearch(null, id);
                  }}
                >
                  <Icon size={15} /> {label}
                </button>
              ))}
            </div>
          </div>

          {error && <p style={{ color: '#f87171' }}>{error}</p>}
          {loading && <p style={{ color: 'var(--muted)' }}>Loading...</p>}

          {/* Search Results */}
          {!loading && view === 'search' && (
            <>
              {searchType === 'song' && renderTrackList(results)}

              {(searchType === 'album' || searchType === 'artist') && (
                <div className="grid-cards">
                  {results.map((item) => (
                    <div
                      key={item.id}
                      className={`card ${item.kind}`}
                      onClick={() => openCollection(item)}
                    >
                      <img src={item.thumbnail} alt={item.title} />
                      <div className="truncate" style={{ fontWeight: 600 }}>
                        {item.title}
                      </div>
                      {item.artist && (
                        <div className="truncate" style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                          {item.artist}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Album / Artist Detail View */}
          {!loading && view === 'detail' && detailHeader && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <button
                className="chip"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setView('search')}
              >
                <ArrowLeft size={15} /> Back to results
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
                <img
                  src={detailHeader.thumbnail}
                  alt={detailHeader.title}
                  style={{
                    width: 110,
                    height: 110,
                    borderRadius: detailHeader.kind === 'artist' ? '50%' : '12px',
                    objectFit: 'cover',
                  }}
                />
                <div>
                  <span style={{ fontSize: '0.8rem', color: 'var(--accent)', textTransform: 'uppercase' }}>
                    {detailHeader.kind}
                  </span>
                  <h2>{detailHeader.title}</h2>
                  {detailTracks.length > 0 && (
                    <button
                      className="btn-primary"
                      style={{ marginTop: 10, padding: '8px 16px' }}
                      onClick={() => playTrackNow(detailTracks[0], detailTracks)}
                    >
                      <Play size={16} /> Play All
                    </button>
                  )}
                </div>
              </div>

              {renderTrackList(detailTracks)}
            </div>
          )}

          {/* Liked Songs View */}
          {view === 'favorites' && (
            <div>
              <h2 style={{ marginBottom: 14 }}>Liked Songs</h2>
              {favorites.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>No liked songs yet.</p>
              ) : (
                renderTrackList(favorites)
              )}
            </div>
          )}
        </main>

        {/* Right Queue & Official Stream Engine */}
        <aside className="queue-panel">
          <h3>Up Next ({queue.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto' }}>
            {queue.map((item, idx) => (
              <div
                key={`${item.id}-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '6px 8px',
                  borderRadius: 6,
                  background: idx === currentIndex ? 'var(--panel-hover)' : 'transparent',
                }}
              >
                <div
                  style={{ overflow: 'hidden', cursor: 'pointer', flex: 1 }}
                  onClick={() => loadVideoByIndex(idx)}
                >
                  <div
                    className="truncate"
                    style={{
                      fontSize: '0.88rem',
                      fontWeight: idx === currentIndex ? 700 : 400,
                      color: idx === currentIndex ? 'var(--accent)' : 'var(--text)',
                    }}
                  >
                    {item.title}
                  </div>
                  <div className="truncate" style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                    {item.artist}
                  </div>
                </div>
                <button className="icon-btn" onClick={() => removeFromQueue(idx)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          {/* Official YouTube IFrame Player Container (200x200px per YouTube API ToS) */}
          <div className="yt-engine-box">
            <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
              YouTube Audio Stream Engine
            </span>
            <div className="yt-frame-wrapper">
              <div id="yt-audio-player" />
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Audio Transport Bar */}
      <footer className="player-bar">
        <div className="now-playing">
          {currentTrack ? (
            <>
              <img src={currentTrack.thumbnail} alt={currentTrack.title} />
              <div style={{ overflow: 'hidden' }}>
                <div className="truncate" style={{ fontWeight: 600 }}>
                  {currentTrack.title}
                </div>
                <div className="truncate" style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                  {currentTrack.artist}
                </div>
              </div>
            </>
          ) : (
            <span style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
              Select a song to start streaming
            </span>
          )}
        </div>

        <div className="transport">
          <div className="transport-buttons">
            <button
              className={`icon-btn ${shuffle ? 'active' : ''}`}
              onClick={() => setShuffle(!shuffle)}
              title="Shuffle"
            >
              <Shuffle size={18} />
            </button>

            <button
              className="icon-btn"
              onClick={() => loadVideoByIndex(Math.max(0, currentIndex - 1))}
              title="Previous"
            >
              <SkipBack size={20} />
            </button>

            <button className="play-circle" onClick={togglePlay} title="Play / Pause">
              {isPlaying ? <Pause size={20} /> : <Play size={20} />}
            </button>

            <button className="icon-btn" onClick={handleTrackEnded} title="Next">
              <SkipForward size={20} />
            </button>

            <button
              className={`icon-btn ${repeatMode !== 'off' ? 'active' : ''}`}
              onClick={cycleRepeat}
              title={`Repeat: ${repeatMode}`}
            >
              {repeatMode === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
            </button>
          </div>

          <div className="scrubber">
            <span>{formatSeconds(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              value={currentTime}
              onChange={handleSeek}
              style={{ flex: 1 }}
            />
            <span>{formatSeconds(duration)}</span>
          </div>
        </div>

        <div className="volume-box">
          <button className="icon-btn" onClick={toggleMute}>
            {isMuted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={isMuted ? 0 : volume}
            onChange={handleVolume}
            style={{ width: 100 }}
          />
        </div>
      </footer>
    </div>
  );
}