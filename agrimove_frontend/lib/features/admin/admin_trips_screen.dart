import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import 'admin_shared.dart';

class AdminTripsScreen extends StatefulWidget {
  const AdminTripsScreen({super.key});
  @override
  State<AdminTripsScreen> createState() => _State();
}

class _State extends State<AdminTripsScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _error;
  String? _status;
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
    final res = await AdminService.listTrips(status: _status, page: _page);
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
        adminHdr('Trips ($_total)', Icons.route_outlined),
        adminFilterRow([
          null,
          'ASSIGNED',
          'ACCEPTED',
          'IN_PROGRESS',
          'DELIVERED',
          'CANCELLED'
        ], _status, (v) {
          setState(() {
            _status = v;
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
          icon: Icons.route_outlined,
          title: 'No trips',
          subtitle: 'No trips match the filter.');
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
          final t = _items[i];
          final veh = t['vehicleId'] is Map ? t['vehicleId'] as Map : null;
          final req = t['requestId'] is Map ? t['requestId'] as Map : null;
          final vt =
              veh?['vehicleType']?.toString().replaceAll('_', ' ') ?? '—';
          final reg = veh?['registrationNumber']?.toString() ?? '';
          final crop = req?['cropName']?.toString() ?? '—';
          final qty = req?['quantityTonnes']?.toString() ?? '';
          final stat = t['status']?.toString() ?? '—';
          return adminTile(
            title: '$crop${qty.isNotEmpty ? " — ${qty}T" : ""}',
            subtitle:
                '$vt${reg.isNotEmpty ? " ($reg)" : ""}  •  ${_fmt(t["createdAt"]?.toString())}',
            trailing: StatusBadge(stat),
          );
        },
      ),
    );
  }

  String _fmt(String? iso) {
    if (iso == null) return '';
    try {
      final d = DateTime.parse(iso);
      return '${d.day}/${d.month}/${d.year}';
    } catch (_) {
      return iso;
    }
  }
}
