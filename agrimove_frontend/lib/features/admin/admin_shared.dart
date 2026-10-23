// Re-export StatusBadge so screens only need one import for badges
export '../../shared/status_badge.dart' show StatusBadge;

import 'package:flutter/material.dart';
import '../../core/theme.dart';

Widget adminHdr(String title, IconData icon) {
  return Container(
    padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
    color: AppTheme.surface,
    child: Row(children: [
      Icon(icon, size: 18, color: AppTheme.adminColor),
      const SizedBox(width: 8),
      Text(title,
          style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w600,
              color: AppTheme.textPrimary)),
    ]),
  );
}

Widget adminFilterRow(
  List<String?> opts,
  String? selected,
  void Function(String?) onSel,
) {
  return Container(
    color: AppTheme.surface,
    height: 40,
    child: ListView.separated(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      itemCount: opts.length,
      separatorBuilder: (_, __) => const SizedBox(width: 6),
      itemBuilder: (_, i) {
        final v = opts[i];
        final sel = selected == v;
        return GestureDetector(
          onTap: () => onSel(v),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(
              color: sel ? AppTheme.adminColor : AppTheme.surface,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(
                  color: sel ? AppTheme.adminColor : AppTheme.border),
            ),
            child: Center(
                child: Text(
              v?.replaceAll('_', ' ') ?? 'All',
              style: TextStyle(
                  fontSize: 11,
                  color: sel ? Colors.white : AppTheme.textPrimary),
            )),
          ),
        );
      },
    ),
  );
}

Widget adminTile({
  required String title,
  required String subtitle,
  Widget? trailing,
}) {
  return Card(
    margin: const EdgeInsets.only(bottom: 8),
    elevation: 0,
    shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: const BorderSide(color: AppTheme.border)),
    child: ListTile(
      dense: true,
      title: Text(title,
          style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w500,
              color: AppTheme.textPrimary)),
      subtitle: Text(subtitle,
          style: const TextStyle(fontSize: 11, color: AppTheme.textSecondary)),
      trailing: trailing,
    ),
  );
}
