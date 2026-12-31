import 'package:flutter/material.dart';

/// Professional AgriMove Agricultural Technology Palette
class AppColors {
  static const forest = primaryGreen,
      mint = lightGreen,
      charcoal = textDark,
      cream = surfaceWhite,
      yellow = warningLight,
      lavender = lightGreen;
  static const chartColors = [
    primaryGreen,
    Color(0xFF66AD70),
    Color(0xFFE5AD48),
    infoBlue
  ];

  // Primary & Secondary Brand Colors
  static const Color primaryGreen = Color(0xFF1B5E20);
  static const Color secondaryGreen = Color(0xFF2E7D32);
  static const Color lightGreen = Color(0xFFE8F5E9);
  static const Color accentSage = Color(0xFFE8F5E9);
  static const Color accentEarth = Color(0xFF905F3C);

  // Surfaces & Backgrounds
  static const Color backgroundLight = Color(0xFFFFFFFF);
  static const Color surfaceWhite = Color(0xFFFFFFFF); // Pure White Surface
  static const Color surfaceMuted = Color(0xFFF5F7F5);
  static const Color surfaceCard = Color(0xFFFFFFFF);

  // Typography Palette (Slate)
  static const Color textDark = Color(0xFF17251B);
  static const Color textBody = Color(0xFF35463A);
  static const Color textMuted = Color(0xFF536458);
  static const Color textSubtle = Color(0xFF657067);

  // Borders & Dividers
  static const Color borderLight = Color(0xFFDFE8E0);
  static const Color borderMedium = Color(0xFFB8C9BB);

  // Status & Feedback Colors
  static const Color errorRed = Color(0xFFB53D35);
  static const Color errorLight = Color(0xFFFFE8DE);
  static const Color warningAmber = Color(0xFF875312);
  static const Color warningLight = Color(0xFFFFF4D9);
  static const Color successGreen = Color(0xFF1B5E20);
  static const Color successLight = Color(0xFFE8F5E9);
  static const Color infoBlue = Color(0xFF24617A);
  static const Color infoLight = Color(0xFFEAF5FA);

  // Backward Compatibility & Accent Highlights
  static const Color darkGreen = Color(0xFF1B5E20);
  static const Color emerald = Color(0xFF2E7D32);
  static const Color emeraldDark = Color(0xFF1B5E20);
  static const Color emeraldLight = Color(0xFFE8F5E9);
  static const Color slate = Color(0xFF536458);
  static const Color slateDark = Color(0xFF17251B);
  static const Color slate300 = Color(0xFFB8C9BB);
  static const Color slate400 = Color(0xFF657067);
}

/// Spacing, Radii, and Border Dimensions
class AppDimensions {
  static const double radiusXs = 10.0;
  static const double radiusSm = 14.0;
  static const double radiusMd = 16.0;
  static const double radiusLg = 20.0;
  static const double radiusXl = 28.0;
  static const double radiusPill = 999.0;

  static const double spacingXs = 4.0;
  static const double spacingSm = 8.0;
  static const double spacingMd = 16.0;
  static const double spacingLg = 24.0;
  static const double spacingXl = 32.0;
  static const double spacing2Xl = 48.0;
}

/// Subtle SaaS Elevation and Shadow Tokens
class AppShadows {
  static BoxDecoration panel({Color color = AppColors.surfaceWhite}) =>
      BoxDecoration(
          color: color,
          border: Border.all(color: AppColors.borderLight),
          borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
          boxShadow: cardShadow);

  static List<BoxShadow> get cardShadow => const [
        BoxShadow(
          color: Color(0x080F172A),
          blurRadius: 8,
          offset: Offset(0, 2),
        ),
        BoxShadow(
          color: Color(0x040F172A),
          blurRadius: 2,
          offset: Offset(0, 1),
        ),
      ];

  static List<BoxShadow> get elevatedShadow => const [
        BoxShadow(
          color: Color(0x100F172A),
          blurRadius: 16,
          offset: Offset(0, 4),
        ),
        BoxShadow(
          color: Color(0x060F172A),
          blurRadius: 4,
          offset: Offset(0, 2),
        ),
      ];
}

class AppTheme {
  static ThemeData get lightTheme {
    return ThemeData(
      useMaterial3: true,
      fontFamily: 'Roboto',
      splashFactory: InkSparkle.splashFactory,
      textTheme: Typography.material2021().black.apply(
          bodyColor: AppColors.charcoal,
          displayColor: AppColors.charcoal,
          fontFamily: 'Roboto'),
      chipTheme: ChipThemeData(
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppDimensions.radiusSm)),
          showCheckmark: false,
          backgroundColor: Colors.white,
          selectedColor: AppColors.mint,
          side: BorderSide.none,
          labelStyle: const TextStyle(
              fontFamily: 'Roboto',
              fontWeight: FontWeight.w600,
              fontSize: 13,
              color: AppColors.charcoal)),
      dialogTheme: DialogThemeData(
          backgroundColor: Colors.white,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
          surfaceTintColor: Colors.transparent),
      bottomSheetTheme: const BottomSheetThemeData(
          backgroundColor: Colors.white,
          surfaceTintColor: Colors.transparent,
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.vertical(top: Radius.circular(28)))),
      snackBarTheme: SnackBarThemeData(
          behavior: SnackBarBehavior.floating,
          backgroundColor: AppColors.charcoal,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(20))),
      tabBarTheme: TabBarThemeData(
          indicator: BoxDecoration(
              color: AppColors.lightGreen,
              borderRadius: BorderRadius.circular(32)),
          indicatorSize: TabBarIndicatorSize.tab,
          dividerColor: Colors.transparent,
          labelColor: AppColors.primaryGreen,
          unselectedLabelColor: AppColors.textBody,
          labelPadding: const EdgeInsets.symmetric(horizontal: 16),
          labelStyle:
              const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
          unselectedLabelStyle:
              const TextStyle(fontWeight: FontWeight.w500, fontSize: 13)),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
          color: AppColors.forest,
          linearTrackColor: AppColors.mint,
          linearMinHeight: 8,
          borderRadius: BorderRadius.all(Radius.circular(20))),
      colorScheme: ColorScheme.fromSeed(
        seedColor: AppColors.primaryGreen,
        primary: AppColors.primaryGreen,
        secondary: AppColors.secondaryGreen,
        secondaryContainer: AppColors.lightGreen,
        primaryContainer: AppColors.lightGreen,
        onSecondaryContainer: AppColors.primaryGreen,
        onPrimaryContainer: AppColors.primaryGreen,
        surfaceContainerLow: AppColors.surfaceMuted,
        surfaceContainerHighest: AppColors.surfaceMuted,
        surface: AppColors.surfaceWhite,
        error: AppColors.errorRed,
      ),
      scaffoldBackgroundColor: AppColors.backgroundLight,
      appBarTheme: const AppBarTheme(
        backgroundColor: AppColors.cream,
        foregroundColor: AppColors.charcoal,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        toolbarHeight: 64,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: AppColors.charcoal,
          fontFamily: "Roboto",
          fontSize: 21,
          fontWeight: FontWeight.bold,
          letterSpacing: -0.2,
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: AppColors.primaryGreen,
          foregroundColor: Colors.white,
          minimumSize: const Size(64, 48),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppDimensions.radiusSm)),
          elevation: 0,
          textStyle: const TextStyle(
            fontFamily: "Roboto",
            fontSize: 15,
            fontWeight: FontWeight.w600,
            letterSpacing: 0.1,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: AppColors.primaryGreen,
          side: const BorderSide(color: AppColors.borderMedium, width: 1),
          minimumSize: const Size(64, 48),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppDimensions.radiusSm)),
          textStyle: const TextStyle(
            fontFamily: "Roboto",
            fontSize: 15,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AppColors.surfaceWhite,
        prefixIconColor: AppColors.primaryGreen,
        helperMaxLines: 2,
        errorMaxLines: 3,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        hintStyle: const TextStyle(color: AppColors.textSubtle, fontSize: 14),
        labelStyle: const TextStyle(color: AppColors.textBody, fontSize: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
          borderSide: const BorderSide(color: AppColors.borderLight),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
          borderSide: const BorderSide(color: AppColors.borderLight),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
          borderSide: const BorderSide(color: AppColors.primaryGreen, width: 2),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
          borderSide: const BorderSide(color: AppColors.errorRed),
        ),
      ),
      dataTableTheme: const DataTableThemeData(
        headingRowColor: WidgetStatePropertyAll(AppColors.surfaceMuted),
        headingTextStyle:
            TextStyle(color: AppColors.textBody, fontWeight: FontWeight.w600),
        dividerThickness: 0.7,
      ),
      cardTheme: CardThemeData(
        color: AppColors.surfaceCard,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
          side: const BorderSide(color: AppColors.borderLight),
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: AppColors.borderLight,
        thickness: 1,
        space: 24,
      ),
    );
  }
}
