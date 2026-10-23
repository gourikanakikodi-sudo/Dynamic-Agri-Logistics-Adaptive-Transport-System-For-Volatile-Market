import 'package:flutter/material.dart';

class StatusBadge extends StatelessWidget {
  final String status;
  const StatusBadge(this.status, {super.key});

  @override
  Widget build(BuildContext context) {
    final cfg = _config(status.toUpperCase());
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: cfg.$2,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        _label(status),
        style:
            TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: cfg.$1),
      ),
    );
  }

  String _label(String s) => s
      .replaceAll('_', ' ')
      .split(' ')
      .map((w) => w.isEmpty
          ? ''
          : '${w[0].toUpperCase()}${w.substring(1).toLowerCase()}')
      .join(' ');

  (Color, Color) _config(String s) => switch (s) {
        'DRAFT' => (const Color(0xFF6B7280), const Color(0xFFF3F4F6)),
        'OPEN' => (const Color(0xFF2563EB), const Color(0xFFEFF6FF)),
        'MATCHED' => (const Color(0xFF7C3AED), const Color(0xFFF5F3FF)),
        'BOOKED' => (const Color(0xFF16A34A), const Color(0xFFF0FDF4)),
        'PENDING' => (const Color(0xFFF59E0B), const Color(0xFFFFFBEB)),
        'CONFIRMED' => (const Color(0xFF16A34A), const Color(0xFFF0FDF4)),
        'IN_TRANSIT' => (const Color(0xFF2563EB), const Color(0xFFEFF6FF)),
        'IN_PROGRESS' => (const Color(0xFF2563EB), const Color(0xFFEFF6FF)),
        'ASSIGNED' => (const Color(0xFFF59E0B), const Color(0xFFFFFBEB)),
        'ACCEPTED' => (const Color(0xFF16A34A), const Color(0xFFF0FDF4)),
        'DELIVERED' => (const Color(0xFF16A34A), const Color(0xFFF0FDF4)),
        'COMPLETED' => (const Color(0xFF16A34A), const Color(0xFFF0FDF4)),
        'CANCELLED' => (const Color(0xFFEF4444), const Color(0xFFFEF2F2)),
        'REJECTED' => (const Color(0xFFEF4444), const Color(0xFFFEF2F2)),
        'EXPIRED' => (const Color(0xFF6B7280), const Color(0xFFF3F4F6)),
        _ => (const Color(0xFF6B7280), const Color(0xFFF3F4F6)),
      };
}
