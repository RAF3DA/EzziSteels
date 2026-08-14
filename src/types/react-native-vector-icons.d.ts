// Ambient types for react-native-vector-icons v10, which ships JS + Flow but no
// TypeScript definitions, and has no @types package installed here.
// Only the icon-font components the app actually uses are declared.

declare module 'react-native-vector-icons/MaterialCommunityIcons' {
  import type * as React from 'react';
  import type { TextProps } from 'react-native';

  export interface IconProps extends TextProps {
    name: string;
    size?: number;
    color?: string;
  }

  const Icon: React.ComponentType<IconProps>;
  export default Icon;
}

declare module 'react-native-vector-icons/MaterialIcons' {
  import type * as React from 'react';
  import type { TextProps } from 'react-native';

  export interface IconProps extends TextProps {
    name: string;
    size?: number;
    color?: string;
  }

  const Icon: React.ComponentType<IconProps>;
  export default Icon;
}
