import React from "react";
import { View, StyleSheet, Text, Pressable, Platform, Animated, PanResponder } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import { MediaFilter, SortOption } from "@/lib/media";
import StorageSummary from "@/components/StorageSummary";
import SortBar from "@/components/SortBar";

interface GalleryControlsDrawerProps {
  expanded: boolean;
  bottomInset: number;
  totalItems: number | null;
  loadedItems: number;
  totalSize: number;
  photoCount: number | null;
  videoCount: number | null;
  activeFilter: MediaFilter;
  activeSort: SortOption;
  onToggle: () => void;
  onOpenFeedback: () => void;
  onFilterChange: (filter: MediaFilter) => void;
  onSortChange: (sort: SortOption) => void;
}

export const COLLAPSED_DRAWER_HEIGHT = 52;
export const EXPANDED_DRAWER_HEIGHT = 350;

export default function GalleryControlsDrawer({
  expanded,
  bottomInset,
  totalItems,
  loadedItems,
  totalSize,
  photoCount,
  videoCount,
  activeFilter,
  activeSort,
  onToggle,
  onOpenFeedback,
  onFilterChange,
  onSortChange,
}: GalleryControlsDrawerProps) {
  const [drawerHeight, setDrawerHeight] = React.useState(EXPANDED_DRAWER_HEIGHT);
  const collapsedOffset = Math.max(0, drawerHeight - COLLAPSED_DRAWER_HEIGHT);
  const translateY = React.useRef(new Animated.Value(expanded ? 0 : collapsedOffset)).current;
  const dragStart = React.useRef(expanded ? 0 : collapsedOffset);
  const dragOffset = React.useRef(expanded ? 0 : collapsedOffset);
  const didDrag = React.useRef(false);

  React.useEffect(() => {
    const target = expanded ? 0 : collapsedOffset;
    dragStart.current = target;
    dragOffset.current = target;
    Animated.spring(translateY, {
      toValue: target,
      useNativeDriver: true,
      tension: 70,
      friction: 12,
    }).start();
  }, [collapsedOffset, expanded, translateY]);

  const panResponder = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 6,
        onPanResponderGrant: () => {
          didDrag.current = false;
          dragStart.current = expanded ? 0 : collapsedOffset;
          translateY.stopAnimation();
        },
        onPanResponderMove: (_, gesture) => {
          if (Math.abs(gesture.dy) > 8) didDrag.current = true;
          const next = Math.max(0, Math.min(collapsedOffset, dragStart.current + gesture.dy));
          dragOffset.current = next;
          translateY.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const movedEnough = Math.abs(gesture.dy) > 50;
          const shouldExpand = movedEnough ? gesture.dy < 0 : dragOffset.current < collapsedOffset / 2;
          const target = shouldExpand ? 0 : collapsedOffset;
          Animated.spring(translateY, {
            toValue: target,
            useNativeDriver: true,
            tension: 70,
            friction: 12,
          }).start();
          if (shouldExpand !== expanded) onToggle();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, {
            toValue: expanded ? 0 : collapsedOffset,
            useNativeDriver: true,
            tension: 70,
            friction: 12,
          }).start();
        },
      }),
    [collapsedOffset, expanded, onToggle, translateY]
  );

  return (
    <Animated.View
      onLayout={({ nativeEvent }) => {
        const nextHeight = Math.ceil(nativeEvent.layout.height);
        setDrawerHeight((current) => (current === nextHeight ? current : nextHeight));
      }}
      style={[
        styles.shell,
        { paddingBottom: Math.max(bottomInset, 12), transform: [{ translateY }] },
      ]}
    >
      <Pressable
        style={styles.feedbackButton}
        onPress={onOpenFeedback}
        accessibilityRole="button"
        accessibilityLabel="Send feedback or report an issue"
        hitSlop={6}
        testID="open-feedback"
      >
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={Colors.primaryDark} />
      </Pressable>

      <Pressable
        onPress={() => {
          if (didDrag.current) {
            didDrag.current = false;
            return;
          }
          if (Platform.OS !== "web") Haptics.selectionAsync();
          onToggle();
        }}
        style={styles.drawerHeader}
        {...panResponder.panHandlers}
        testID="gallery-controls-toggle"
        accessibilityRole="button"
        accessibilityLabel={expanded ? "Collapse filter tray" : "Expand filter tray"}
      >
        <View style={styles.handle} />
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Filter</Text>
          <View style={styles.chevron}>
            <Ionicons
              name={expanded ? "chevron-down" : "chevron-up"}
              size={18}
              color={Colors.primary}
            />
          </View>
        </View>
      </Pressable>

      <View style={styles.content}>
        <StorageSummary
          totalItems={totalItems}
          loadedItems={loadedItems}
          totalSize={totalSize}
          photoCount={photoCount}
          videoCount={videoCount}
          activeFilter={activeFilter}
          onFilterChange={onFilterChange}
        />
        <SortBar activeSort={activeSort} onSortChange={onSortChange} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
    backgroundColor: Colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: Colors.border,
    shadowColor: "#07101F",
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 20,
  },
  feedbackButton: {
    position: "absolute",
    right: 18,
    top: -46,
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: "#DCE4EE",
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 7,
    elevation: 8,
  },
  drawerHeader: {
    minHeight: COLLAPSED_DRAWER_HEIGHT,
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 8,
    justifyContent: "center",
  },
  handle: {
    width: 34,
    height: 3.5,
    borderRadius: 999,
    backgroundColor: Colors.surfaceHighlight,
    alignSelf: "center",
    marginBottom: 4,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 28,
  },
  headerTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    color: Colors.background,
  },
  chevron: {
    position: "absolute",
    right: 0,
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 12,
    paddingTop: 4,
    gap: 8,
  },
});
