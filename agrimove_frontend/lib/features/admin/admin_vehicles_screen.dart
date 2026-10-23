import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import 'admin_shared.dart';

class AdminVehiclesScreen extends StatefulWidget {
  const AdminVehiclesScreen({super.key});
  @override
  State<AdminVehiclesScreen> createState() => _State();
}

class _State extends State<AdminVehiclesScreen> {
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
    final res = await AdminService.listVehicles(status: _status, page: _page);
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
        adminHdr('Vehicles ($_total)', Icons.directions_car_outlined),
        adminFilterRow([
          null,
          'AVAILABLE',
          'ASSIGNED',
          'IN_SERVICE',
          'MAINTENANCE',
          'INACTIVE'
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
          icon: Icons.directions_car_outlined,
          title: 'No vehicles',
          subtitle: 'No vehicles match the filter.');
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
          final v = _items[i];
          final reg = v['registrationNumber']?.toString() ?? '—';
          final type = v['vehicleType']?.toString().replaceAll('_', ' ') ?? '—';
          final make =
              '${v['make'] ?? ''} ${v['model'] ?? ''} ${v['year'] ?? ''}'
                  .trim();
          final cap = (v['capacity'] as Map?)?['weightTons']?.toString() ?? '?';
          final stat = v['status']?.toString() ?? '—';
          return adminTile(
            title: '$reg  —  $type',
            subtitle: '$make  •  ${cap}T',
            trailing: StatusBadge(stat),
          );
        },
      ),
    );
  }
}
