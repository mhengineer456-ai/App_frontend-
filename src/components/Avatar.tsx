import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../theme';

interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const AVATAR_COLORS = [
  '#2F4BFF',
  '#00B8A9',
  '#F79009',
  '#7C3AED',
  '#EC4899',
  '#06B6D4',
  '#10B981',
];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % AVATAR_COLORS.length;
  return AVATAR_COLORS[index];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (!parts.length || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Avatar: React.FC<AvatarProps> = ({ name, size = 'md' }) => {
  const { typography } = useAppTheme();

  const getDimensions = (): { dim: number; fontSize: number } => {
    switch (size) {
      case 'sm':
        return { dim: 32, fontSize: 12 };
      case 'lg':
        return { dim: 56, fontSize: 20 };
      case 'xl':
        return { dim: 76, fontSize: 26 };
      case 'md':
      default:
        return { dim: 44, fontSize: 16 };
    }
  };

  const { dim, fontSize } = getDimensions();
  const initials = getInitials(name);
  const bgColor = getAvatarColor(name);

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Avatar for ${name}`}
      style={[
        styles.container,
        {
          width: dim,
          height: dim,
          borderRadius: dim / 2,
          backgroundColor: bgColor,
        },
      ]}
    >
      <Text
        style={[
          styles.text,
          {
            fontSize,
            fontFamily: typography.fontFamily.semiBold,
          },
        ]}
      >
        {initials}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
});
