import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

enum StatusBadgeSize { small, regular }

/// Standardized Status Badge Chip for AgriMove
class StatusBadge extends StatelessWidget {
  final String status;
  final String? customLabel;
  final Color? customColor;
  final StatusBadgeSize size;
  final bool showIcon;

  const StatusBadge({
    super.key,
    required this.status,
    this.customLabel,
    this.customColor,
    this.size = StatusBadgeSize.regular,
    this.showIcon = true,
  });

  @override
  Widget build(BuildContext context) {
    final config = _resolveStatusConfig(status.toUpperCase());
    final effectiveColor = customColor ?? config.color;
    final effectiveBg = config.bgColor;
    final effectiveLabel = customLabel ?? config.label;

    final isSmall = size == StatusBadgeSize.small;
    final horizontalPad = isSmall ? 10.0 : 12.0;
    final verticalPad = isSmall ? 5.0 : 7.0;
    final fontSize = isSmall ? 10.5 : 12.0;
    final iconSize = isSmall ? 11.0 : 13.0;

    return Container(
      padding: EdgeInsets.symmetric(
          horizontal: horizontalPad, vertical: verticalPad),
      decoration: BoxDecoration(
        color: effectiveBg,
        borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          if (showIcon) ...[
            Icon(config.icon, size: iconSize, color: effectiveColor),
            const SizedBox(width: 4),
          ],
          Flexible(
              child: Text(
            effectiveLabel,
            style: TextStyle(
              fontSize: fontSize,
              fontWeight: FontWeight.w600,
              color: effectiveColor,
              letterSpacing: 0.1,
            ),
          )),
        ],
      ),
    );
  }

  _StatusConfig _resolveStatusConfig(String key) {
    switch (key) {
      // Positive / Active / Completed
      case 'AVAILABLE':
        return const _StatusConfig('Available', AppColors.successGreen,
            AppColors.lightGreen, Icons.check_circle_outline);
      case 'ACCEPTED':
        return const _StatusConfig('Accepted', AppColors.successGreen,
            AppColors.lightGreen, Icons.thumb_up_alt_outlined);
      case 'DELIVERED':
        return const _StatusConfig('Delivered', AppColors.successGreen,
            AppColors.lightGreen, Icons.task_alt);
      case 'COMPLETED':
        return const _StatusConfig('Completed', AppColors.successGreen,
            AppColors.lightGreen, Icons.verified_outlined);
      case 'ACTIVE':
        return const _StatusConfig('Active', AppColors.successGreen,
            AppColors.lightGreen, Icons.circle);
      case 'EXCELLENT':
        return const _StatusConfig('Excellent', AppColors.successGreen,
            AppColors.lightGreen, Icons.star);

      // In Progress / En Route / Transit
      case 'IN_TRANSIT':
        return const _StatusConfig('In Transit', AppColors.infoBlue,
            AppColors.infoLight, Icons.local_shipping_outlined);
      case 'EN_ROUTE_PICKUP':
        return const _StatusConfig('En Route', AppColors.infoBlue,
            AppColors.infoLight, Icons.navigation_outlined);
      case 'PICKED_UP':
        return const _StatusConfig('Picked Up', AppColors.infoBlue,
            AppColors.infoLight, Icons.archive_outlined);
      case 'AT_PICKUP':
        return const _StatusConfig('At Pickup', AppColors.infoBlue,
            AppColors.infoLight, Icons.pin_drop_outlined);
      case 'ARRIVED':
      case 'AT_DELIVERY':
        return const _StatusConfig('At Delivery', AppColors.secondaryGreen,
            AppColors.lightGreen, Icons.location_on_outlined);
      case 'GOOD':
        return const _StatusConfig('Good', AppColors.secondaryGreen,
            AppColors.lightGreen, Icons.thumb_up_outlined);

      // Pending / Requested / Reserved
      case 'REQUESTED':
        return const _StatusConfig('Requested', AppColors.warningAmber,
            AppColors.warningLight, Icons.hourglass_top_outlined);
      case 'MATCHED':
        return const _StatusConfig('Matched', AppColors.warningAmber,
            AppColors.warningLight, Icons.link);
      case 'ASSIGNED':
        return const _StatusConfig('Assigned', AppColors.infoBlue,
            AppColors.infoLight, Icons.assignment_ind_outlined);
      case 'RESERVED':
        return const _StatusConfig('Reserved', AppColors.warningAmber,
            AppColors.warningLight, Icons.bookmark_border);
      case 'IDLE':
        return const _StatusConfig('Idle', AppColors.slate,
            AppColors.surfaceMuted, Icons.pause_circle_outline);
      case 'ACCEPTABLE':
        return const _StatusConfig('Acceptable', AppColors.warningAmber,
            AppColors.warningLight, Icons.rule);

      // Inactive / Cancelled / Rejected / Sold
      case 'SOLD':
        return const _StatusConfig('Sold', AppColors.textBody,
            AppColors.surfaceMuted, Icons.sell_outlined);
      case 'CANCELLED':
        return const _StatusConfig('Cancelled', AppColors.errorRed,
            AppColors.errorLight, Icons.cancel_outlined);
      case 'REJECTED':
        return const _StatusConfig(
            'Rejected', AppColors.errorRed, AppColors.errorLight, Icons.block);
      case 'MAINTENANCE':
        return const _StatusConfig('Maintenance', AppColors.errorRed,
            AppColors.errorLight, Icons.build_outlined);
      case 'DAMAGED':
        return const _StatusConfig('Damaged', AppColors.errorRed,
            AppColors.errorLight, Icons.report_problem_outlined);

      // User Roles
      case 'FARMER':
        return const _StatusConfig('Farmer', AppColors.primaryGreen,
            AppColors.lightGreen, Icons.agriculture);
      case 'AGENT':
        return const _StatusConfig('Agent', AppColors.infoBlue,
            AppColors.infoLight, Icons.business_center_outlined);
      case 'DRIVER':
        return const _StatusConfig('Driver', AppColors.warningAmber,
            AppColors.warningLight, Icons.directions_car_outlined);
      case 'ADMIN':
        return const _StatusConfig('Admin', AppColors.infoBlue,
            AppColors.infoLight, Icons.admin_panel_settings_outlined);

      default:
        final formatted = key.replaceAll('_', ' ').toLowerCase();
        final capitalized = formatted.isNotEmpty
            ? '${formatted[0].toUpperCase()}${formatted.substring(1)}'
            : key;
        return _StatusConfig(capitalized, AppColors.slate,
            AppColors.surfaceMuted, Icons.info_outline);
    }
  }
}

class _StatusConfig {
  final String label;
  final Color color;
  final Color bgColor;
  final IconData icon;

  const _StatusConfig(this.label, this.color, this.bgColor, this.icon);
}
