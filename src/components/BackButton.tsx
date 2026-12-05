import React from 'react';
import { Pressable, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAppTheme } from '../theme';

interface BackButtonProps {
  fallbackRoute?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  iconColor?: string;
}

export const BackButton: React.FC<BackButtonProps> = ({
  fallbackRoute,
  onPress,
  style,
  iconColor,
}) => {
  const navigation = useNavigation<any>();
  const { colors } = useAppTheme();

  const handlePress = () => {
    if (onPress) {
      onPress();
      return;
    }
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else if (fallbackRoute) {
      navigation.navigate(fallbackRoute);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Go back"
      onPress={handlePress}
      hitSlop={10}
      style={[
        {
          width: 34,
          height: 34,
          borderRadius: 9,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Ionicons name="arrow-back" size={18} color={iconColor || colors.text} />
    </Pressable>
  );
};
