import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import 'admin_shared.dart';

class AdminDriversScreen extends StatefulWidget {
  const AdminDriversScreen({super.key});
  @override
  State<AdminDriversScreen> createState() => _State();
}

class _State extends State<AdminDriversScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _error;
  String? _avail;
  int _total = 0;
  int _page = 1;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res =
        await AdminService.listDrivers(availability: _avail, page: _page);
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _items = AdminService.extractList(res);
        _total = AdminService.extractTotal(res);
        _loading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      body: Column(children: [
        adminHdr('Drivers ($_total)', Icons.drive_eta_outlined),
        adminFilterRow(
            [null, 'AVAILABLE', 'ON_TRIP', 'OFF_DUTY', 'ON_LEAVE'], _avail,
            (v) {
          setState(() {
            _avail = v;
            _page = 1;
          });
          _load();
        }),
        const Divider(height: 1, color: AppTheme.border),
        Expanded(child: _body()),
      ]),
    );
  }

  Widget _body() {
    if (_loading) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.adminColor));
    }
    if (_error != null) return ErrorState(message: _error!, onRetry: _load);
    if (_items.isEmpty) {
      return const EmptyState(
          icon: Icons.drive_eta_outlined,
          title: 'No drivers',
          subtitle: 'No drivers match the filter.');
    }
    return RefreshIndicator(
      onRefresh: _load,
      color: AppTheme.adminColor,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _items.length + (_total > _items.length ? 1 : 0),
        itemBuilder: (_, i) {
          if (i == _items.length) {
            return TextButton(
                onPressed: () {
                  setState(() => _page++);
                  _load();
                },
                child: const Text('Load more'));
          }
          final d = _items[i];
          final user = d['userId'] is Map ? d['userId'] as Map : null;
          final name = user?['fullName']?.toString() ??
              d['licenseNumber']?.toString() ??
              '—';
          final lic = d['licenseNumber']?.toString() ?? '—';
          final avail = d['availability']?.toString() ?? '—';
          final vstat = d['verificationStatus']?.toString() ?? '—';
          return adminTile(
            title: name,
            subtitle: 'License: $lic  •  $vstat',
            trailing: StatusBadge(avail),
          );
        },
      ),
    );
  }
}
