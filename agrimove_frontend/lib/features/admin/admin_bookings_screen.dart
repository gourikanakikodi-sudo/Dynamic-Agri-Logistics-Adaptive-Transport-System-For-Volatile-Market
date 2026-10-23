import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import 'admin_shared.dart';

class AdminBookingsScreen extends StatefulWidget {
  const AdminBookingsScreen({super.key});
  @override
  State<AdminBookingsScreen> createState() => _State();
}

class _State extends State<AdminBookingsScreen> {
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
    final res = await AdminService.listBookings(status: _status, page: _page);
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
        adminHdr('Bookings ($_total)', Icons.book_outlined),
        adminFilterRow([
          null,
          'PENDING',
          'CONFIRMED',
          'REJECTED',
          'CANCELLED',
          'COMPLETED'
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
          icon: Icons.book_outlined,
          title: 'No bookings',
          subtitle: 'No bookings match the filter.');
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
          final b = _items[i];
          final veh = b['vehicleId'] is Map ? b['vehicleId'] as Map : null;
          final vt =
              veh?['vehicleType']?.toString().replaceAll('_', ' ') ?? '—';
          final reg = veh?['registrationNumber']?.toString() ?? '—';
          final cost = b['estimatedCost'] != null
              ? '₹${(b['estimatedCost'] as num).toStringAsFixed(0)}'
              : '—';
          final stat = b['status']?.toString() ?? '—';
          return adminTile(
            title: '$vt — $reg',
            subtitle:
                'Est. Cost: $cost  •  ${_fmt(b['createdAt']?.toString())}',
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
