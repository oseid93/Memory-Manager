# Dlt (short for "Delete")

A mobile app built with Expo that allows users to browse their device's photo/video library, view storage usage for each item, and delete selected media to free up space.

## Architecture

- **Frontend**: Expo (React Native) with Expo Router for file-based routing
- **Backend**: Express server (port 5000) - serves landing page and API endpoints
- **State Management**: Local state with useState (no server-side data needed)
- **Media Access**: expo-media-library for device photo/video access

## Key Dependencies

- expo-media-library - Access device photo/video library
- expo-image - Efficient image rendering
- expo-video ~3.0.16 - Video playback (useVideoPlayer + VideoView, compatible with SDK 54)
- expo-image-manipulator ~14.0.8 - Photo compression/resize (SDK 54 compatible — do NOT install latest)
- expo-file-system - Used via /legacy import to read compressed file size
- expo-haptics - Haptic feedback on interactions
- @expo-google-fonts/inter - Custom font
- @tanstack/react-query - Query client (available but not primary for this app)

## App Structure

```
app/
  _layout.tsx       - Root layout with font loading, providers
  index.tsx         - Main gallery screen with loading overlay

components/
  MediaViewer.tsx   - Full-screen media preview with swipe navigation, video playback, photo Compress button
  MediaThumbnail.tsx - Individual media item with size overlay
  PermissionScreen.tsx - Permission request UI
  SelectionBar.tsx  - Bottom bar for delete/compress/select actions
  SortBar.tsx       - Sort options (size, date, name)
  StorageSummary.tsx - Storage summary with integrated filter tabs (All/Photos/Videos)
  CompressSheet.tsx - Bottom-sheet modal with 3 compression presets (high/medium/low quality)

lib/
  media.ts          - Media library utilities (fetch, delete, format, estimateFileSize)
  query-client.ts   - React Query client config

constants/
  colors.ts         - White and purple color palette
```

## Features

- Request media library permission with proper denied/settings flow
- Grid gallery of all photos and videos from device
- File size estimated from resolution/bitrate (no slow getAssetInfoAsync calls)
- Video duration badge on video items
- Filter by All/Photos/Videos (integrated into StorageSummary)
- Sort by size, date, or name
- Storage summary with total size, photo count, video count
- Long-press to enter multi-select mode
- Select/deselect individual items or select all
- Delete selected items with confirmation
- Full-screen media preview with horizontal swipe navigation
- Video playback using expo-video with native controls (only active video plays)
- Play/pause controlled by active slide — no overlapping audio
- Loading overlay while media library loads
- Pull-to-refresh to reload library

## Technical Notes

- expo-video v3 with useVideoPlayer: create player WITHOUT auto-play in setup callback; use useEffect to play/pause based on active slide index via React Context
- getAssetInfoAsync resolves ph:// URIs to localUri for video playback
- estimateFileSize() in lib/media.ts avoids slow getAssetInfoAsync enrichment for the gallery
- expo-av is deprecated/non-functional in SDK 54 — do NOT use it for video playback
- ActiveIndexContext pattern: parent tracks currentIndex, video components read it to decide play/pause

## Theme

White background with purple (#4A13D6) accent, navy-purple (#17083F) text and lavender surfaces (palette in constants/colors.ts). Red is kept for delete actions.
