import './globals.css';

export const metadata = {
  title: 'MUI — Audio Streamer',
  description: 'Audio-first music streaming powered by YouTube API',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}