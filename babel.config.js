module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    // react-native-reanimated has been a dependency all along, but its Babel
    // plugin was never configured — so anything that compiles a worklet failed
    // at runtime with "Failed to create a worklet" / "Cannot read property
    // 'makeMutable' of undefined". Gesture-handler's ReanimatedSwipeable (used by
    // design/SwipeRow) is the first thing in the app to rely on it.
    //
    // MUST stay last in this list; the plugin requires it.
    'react-native-reanimated/plugin',
  ],
};
