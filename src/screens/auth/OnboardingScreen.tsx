import React, { useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AuthStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { useAppTheme } from '../../theme';
import { Button } from '../../components/Button';

const { width } = Dimensions.get('window');

interface Slide {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
}

const SLIDES: Slide[] = [
  {
    id: '1',
    icon: 'barcode-outline',
    title: 'Scan any lot',
    description: 'Point your camera at a barcode or QR code to log a material lot in seconds.',
  },
  {
    id: '2',
    icon: 'git-commit-outline',
    title: 'Track every status',
    description: 'Mark lots as pending, in progress or completed and keep a clear history.',
  },
  {
    id: '3',
    icon: 'notifications-outline',
    title: 'Stay informed',
    description: 'Get a notification the moment a completed lot is scanned again.',
  },
];

export const OnboardingScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, typography } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const setOnboarded = useAuthStore((s) => s.setOnboarded);

  const [currentIndex, setCurrentIndex] = useState(0);
  const flatListRef = useRef<FlatList<Slide>>(null);

  const handleFinish = async () => {
    await setOnboarded(true);
    navigation.replace('Login');
  };

  const handleNext = () => {
    if (currentIndex < SLIDES.length - 1) {
      flatListRef.current?.scrollToIndex({
        index: currentIndex + 1,
        animated: true,
      });
    } else {
      handleFinish();
    }
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const index = Math.round(x / width);
    if (index !== currentIndex) {
      setCurrentIndex(index);
    }
  };

  const isLast = currentIndex === SLIDES.length - 1;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.bg,
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 24),
        },
      ]}
    >
      <View style={styles.header}>
        <View />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip onboarding"
          onPress={handleFinish}
          style={styles.skipButton}
          hitSlop={12}
        >
          <Text
            style={[
              styles.skipText,
              {
                color: colors.primary,
                fontFamily: typography.fontFamily.semiBold,
              },
            ]}
          >
            Skip
          </Text>
        </Pressable>
      </View>

      <FlatList
        ref={flatListRef}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width }]}>
            <View
              style={[
                styles.iconWrapper,
                {
                  backgroundColor: colors.primaryContainer,
                },
              ]}
            >
              <Ionicons
                name={item.icon}
                size={64}
                color={colors.primary}
              />
            </View>

            <Text
              style={[
                styles.title,
                {
                  color: colors.text,
                  fontSize: typography.fontSize['3xl'],
                  fontFamily: typography.fontFamily.bold,
                },
              ]}
            >
              {item.title}
            </Text>

            <Text
              style={[
                styles.description,
                {
                  color: colors.textSecondary,
                  fontSize: typography.fontSize.base,
                  fontFamily: typography.fontFamily.regular,
                },
              ]}
            >
              {item.description}
            </Text>
          </View>
        )}
      />

      <View style={styles.footer}>
        <View style={styles.pagination}>
          {SLIDES.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor:
                    i === currentIndex ? colors.primary : colors.border,
                  width: i === currentIndex ? 24 : 8,
                },
              ]}
            />
          ))}
        </View>

        <Button
          label={isLast ? 'Get started' : 'Next'}
          onPress={handleNext}
          size="lg"
          variant="primary"
          style={styles.ctaButton}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    height: 48,
  },
  skipButton: {
    padding: 8,
  },
  skipText: {
    fontSize: 15,
  },
  slide: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  iconWrapper: {
    width: 140,
    height: 140,
    borderRadius: 70,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 40,
  },
  title: {
    textAlign: 'center',
    marginBottom: 16,
    letterSpacing: -0.5,
  },
  description: {
    textAlign: 'center',
    lineHeight: 24,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  dot: {
    height: 8,
    borderRadius: 4,
    marginHorizontal: 4,
  },
  ctaButton: {
    width: '100%',
  },
});
