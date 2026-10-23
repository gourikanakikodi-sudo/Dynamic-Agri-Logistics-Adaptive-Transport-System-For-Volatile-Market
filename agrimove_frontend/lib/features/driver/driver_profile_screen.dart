import 'package:flutter/material.dart';
import '../../core/auth_service.dart';
import '../../core/constants.dart';
import '../../core/theme.dart';
import '../../models/driver.dart';
import '../../services/driver_service.dart';
import '../../shared/empty_state.dart';

class DriverProfileScreen extends StatefulWidget {
  final Driver? profile;
  const DriverProfileScreen({super.key, this.profile});

  @override
  State<DriverProfileScreen> createState() => _DriverProfileScreenState();
}

class _DriverProfileScreenState extends State<DriverProfileScreen> {
  Driver? _driver;
  bool _loading = false;
  String? _error;
  bool _updatingAvail = false;

  @override
  void initState() {
    super.initState();
    if (widget.profile != null) {
      _driver = widget.profile;
    } else {
      _loadProfile();
    }
  }

  Future<void> _loadProfile() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await DriverService.getMyProfile();
    if (!mounted) return;
    if (res['ok'] == true) {
      final data = res['data'] as Map<String, dynamic>?;
      final raw = data?['driver'] ?? data;
      setState(() {
        _driver =
            raw != null ? Driver.fromJson(raw as Map<String, dynamic>) : null;
        _loading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  // ── Availability update ────────────────────────────────────────────────────

  Future<void> _changeAvailability(String newAvail) async {
    if (_driver == null) return;
    setState(() => _updatingAvail = true);
    final res = await DriverService.updateAvailability(_driver!.id, newAvail);
    if (!mounted) return;
    setState(() => _updatingAvail = false);
    if (res['ok'] == true) {
      _snack('Availability updated to ${DriverAvailability.label(newAvail)}',
          AppTheme.primary);
      _loadProfile(); // refresh
    } else {
      _snack(res['message']?.toString() ?? 'Update failed', AppTheme.error);
    }
  }

  void _showAvailabilityPicker() {
    if (_driver == null) return;
    showModalBottomSheet<void>(
      context: context,
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Update Availability',
                  style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                      color: AppTheme.textPrimary)),
              const SizedBox(height: 4),
              Text(
                  'Current: ${DriverAvailability.label(_driver!.availability)}',
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textSecondary)),
              const SizedBox(height: 16),
              ...DriverAvailability.all
                  .where((a) => a != _driver!.availability)
                  .map((a) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(Icons.radio_button_unchecked,
                            size: 18, color: AppTheme.textSecondary),
                        title: Text(DriverAvailability.label(a),
                            style: const TextStyle(fontSize: 14)),
                        onTap: () {
                          Navigator.pop(context);
                          _changeAvailability(a);
                        },
                      )),
            ],
          ),
        ),
      ),
    );
  }

  // ── Build ──────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.driverColor));
    }
    if (_error != null) {
      return ErrorState(message: _error!, onRetry: _loadProfile);
    }
    if (_driver == null) {
      return const EmptyState(
        icon: Icons.person_off_outlined,
        title: 'No driver profile',
        subtitle: 'Your account does not have a driver profile.\n'
            'Ask your logistics provider to register you.',
      );
    }

    return RefreshIndicator(
      onRefresh: _loadProfile,
      color: AppTheme.driverColor,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          _buildAvatar(),
          const SizedBox(height: 20),
          _buildAvailabilityCard(),
          const SizedBox(height: 16),
          _buildInfoCard(),
          const SizedBox(height: 16),
          _buildLicenseCard(),
          if (_driver!.assignedVehicleId != null) ...[
            const SizedBox(height: 16),
            _buildVehicleCard(),
          ],
          const SizedBox(height: 16),
          _buildStatsCard(),
          const SizedBox(height: 24),
          _buildLogoutButton(context),
          const SizedBox(height: 20),
        ]),
      ),
    );
  }

  // ── Avatar / header ────────────────────────────────────────────────────────

  Widget _buildAvatar() {
    final name = _driver!.fullName ?? 'Driver';
    return Row(children: [
      CircleAvatar(
        radius: 32,
        backgroundColor: const Color(0xFFFFFBEB),
        child: Text(
          name.isNotEmpty ? name[0].toUpperCase() : 'D',
          style: const TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.bold,
              color: AppTheme.driverColor),
        ),
      ),
      const SizedBox(width: 16),
      Expanded(
          child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(name,
              style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary)),
          const SizedBox(height: 4),
          Row(children: [
            const Icon(Icons.badge_outlined,
                size: 14, color: AppTheme.textSecondary),
            const SizedBox(width: 4),
            Text(_driver!.licenseNumber,
                style: const TextStyle(
                    fontSize: 13, color: AppTheme.textSecondary)),
          ]),
        ],
      )),
    ]);
  }

  // ── Availability ───────────────────────────────────────────────────────────

  Widget _buildAvailabilityCard() {
    final avail = _driver!.availability;
    final (Color c, Color bg) = switch (avail) {
      'AVAILABLE' => (const Color(0xFF16A34A), AppTheme.primaryLight),
      'ON_TRIP' => (const Color(0xFF2563EB), const Color(0xFFEFF6FF)),
      'OFF_DUTY' => (const Color(0xFF6B7280), const Color(0xFFF3F4F6)),
      'ON_LEAVE' => (const Color(0xFF7C3AED), const Color(0xFFF5F3FF)),
      _ => (AppTheme.textSecondary, AppTheme.background),
    };
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: c.withValues(alpha: 0.3)),
      ),
      child: Row(children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('My Availability',
                  style:
                      TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
              const SizedBox(height: 4),
              Text(DriverAvailability.label(avail),
                  style: TextStyle(
                      fontSize: 16, fontWeight: FontWeight.bold, color: c)),
            ],
          ),
        ),
        if (_updatingAvail)
          const SizedBox(
              width: 24,
              height: 24,
              child: CircularProgressIndicator(
                  color: AppTheme.driverColor, strokeWidth: 2))
        else
          ElevatedButton(
            onPressed: _showAvailabilityPicker,
            style: ElevatedButton.styleFrom(
              backgroundColor: c,
              minimumSize: const Size(0, 36),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(8)),
            ),
            child: const Text('Change', style: TextStyle(fontSize: 13)),
          ),
      ]),
    );
  }

  // ── Info card ──────────────────────────────────────────────────────────────

  Widget _buildInfoCard() {
    return _card('Personal Information', [
      if (_driver!.fullName != null) _row('Name', _driver!.fullName!),
      if (_driver!.email != null) _row('Email', _driver!.email!),
      if (_driver!.phone != null) _row('Phone', _driver!.phone!),
      if (_driver!.employeeId != null && _driver!.employeeId!.isNotEmpty)
        _row('Employee ID', _driver!.employeeId!),
      _row('Verification', _driver!.verificationStatus),
    ]);
  }

  // ── License card ───────────────────────────────────────────────────────────

  Widget _buildLicenseCard() {
    return _card('License', [
      _row('License No.', _driver!.licenseNumber),
      _row('Type', _driver!.licenseType),
      _row('Expiry', _fmtDate(_driver!.licenseExpiry)),
    ]);
  }

  // ── Vehicle card ───────────────────────────────────────────────────────────

  Widget _buildVehicleCard() {
    return _card('Assigned Vehicle', [
      _row('Vehicle ID', _driver!.assignedVehicleId ?? '—'),
      const Text(
        'Full vehicle details visible on the Dashboard.',
        style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
      ),
    ]);
  }

  // ── Stats card ─────────────────────────────────────────────────────────────

  Widget _buildStatsCard() {
    return _card('Performance', [
      _row('Total Trips', '${_driver!.totalTrips}'),
      _row('Rating', '${_driver!.ratingAverage.toStringAsFixed(1)} / 5.0'),
    ]);
  }

  Widget _buildLogoutButton(BuildContext ctx) {
    return SizedBox(
      width: double.infinity,
      height: 48,
      child: OutlinedButton.icon(
        onPressed: () async {
          await AuthService.logout();
          if (!ctx.mounted) return;
          Navigator.pushReplacementNamed(ctx, AppRoutes.login);
        },
        icon: const Icon(Icons.logout_outlined, size: 18),
        label: const Text('Sign Out'),
        style: OutlinedButton.styleFrom(
          foregroundColor: AppTheme.error,
          side: const BorderSide(color: AppTheme.error),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ),
      ),
    );
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  Widget _card(String title, List<Widget> children) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.border),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title,
              style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textSecondary)),
          const Divider(height: 14, color: AppTheme.border),
          ...children,
        ]),
      );

  Widget _row(String k, String v) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
              width: 110,
              child: Text(k,
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textSecondary))),
          Expanded(
              child: Text(v,
                  style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w500,
                      color: AppTheme.textPrimary))),
        ]),
      );

  String _fmtDate(String iso) {
    try {
      final d = DateTime.parse(iso);
      return '${d.day.toString().padLeft(2, '0')}/'
          '${d.month.toString().padLeft(2, '0')}/'
          '${d.year}';
    } catch (_) {
      return iso;
    }
  }

  void _snack(String msg, Color color) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: color,
      behavior: SnackBarBehavior.floating,
    ));
  }
}
