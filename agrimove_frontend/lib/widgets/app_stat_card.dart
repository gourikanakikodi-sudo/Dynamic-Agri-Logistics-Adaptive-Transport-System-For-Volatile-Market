import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

/// Professional KPI & Statistic Card for AgriMove Dashboards
class AppStatCard extends StatelessWidget {
  final String title;
  final String value;
  final IconData icon;
  final Color color;
  final String? subtitle;
  final String? trendText;
  final bool trendPositive;
  final VoidCallback? onTap;

  const AppStatCard({
    super.key,
    required this.title,
    required this.value,
    required this.icon,
    this.color = AppColors.primaryGreen,
    this.subtitle,
    this.trendText,
    this.trendPositive = true,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
        color: AppColors.surfaceWhite,
        elevation: 1,
        shadowColor: AppColors.primaryGreen.withValues(alpha: .09),
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
            side: const BorderSide(color: AppColors.borderLight),
            borderRadius: BorderRadius.circular(AppDimensions.radiusMd)),
        child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
            child: Padding(
                padding: const EdgeInsets.all(17),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(children: [
                        Container(
                            padding: const EdgeInsets.all(8),
                            decoration: const BoxDecoration(
                                color: AppColors.lightGreen,
                                shape: BoxShape.circle),
                            child: Icon(icon,
                                color: AppColors.primaryGreen, size: 19)),
                        const SizedBox(width: 10),
                        Expanded(
                            child: Text(title,
                                style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w600,
                                    height: 1.18,
                                    letterSpacing: -.2))),
                        if (onTap != null)
                          const Icon(Icons.arrow_outward_rounded, size: 16)
                      ]),
                      const SizedBox(height: 14),
                      AnimatedSwitcher(
                          duration: const Duration(milliseconds: 220),
                          child: FittedBox(
                              key: ValueKey(value),
                              fit: BoxFit.scaleDown,
                              alignment: Alignment.centerLeft,
                              child: Text(value,
                                  style: const TextStyle(
                                      color: AppColors.charcoal,
                                      fontSize: 30,
                                      height: 1.1,
                                      letterSpacing: -1.3,
                                      fontWeight: FontWeight.w800)))),
                      if (subtitle != null) ...[
                        const SizedBox(height: 6),
                        Text(subtitle!,
                            style: const TextStyle(
                                fontSize: 12.5,
                                color: AppColors.textBody,
                                height: 1.25))
                      ],
                      if (trendText != null)
                        Text(trendText!,
                            style: TextStyle(
                                color: trendPositive
                                    ? AppColors.forest
                                    : AppColors.errorRed,
                                fontWeight: FontWeight.w600))
                    ]))));
  }
}
