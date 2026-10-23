import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import 'admin_shared.dart';

class AdminRequestsScreen extends StatefulWidget {
  const AdminRequestsScreen({super.key});
  @override
  State<AdminRequestsScreen> createState() => _State();
}

class _State extends State<AdminRequestsScreen> {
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
    final res =
        await AdminService.listTransportRequests(status: _status, page: _page);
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
        adminHdr('Transport Requests ($_total)', Icons.inbox_outlined),
        adminFilterRow([
          null,
          'DRAFT',
          'OPEN',
          'MATCHED',
          'BOOKED',
          'IN_TRANSIT',
          'DELIVERED',
          'CANCELLED',
          'EXPIRED'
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
          icon: Icons.inbox_outlined,
          title: 'No requests',
          subtitle: 'No requests match the filter.');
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
          final r = _items[i];
          final crop = r['cropName']?.toString() ?? 'Unknown Crop';
          final qty = r['quantityTonnes']?.toString() ?? '?';
          final unit = r['unit']?.toString() ?? 'T';
          final pickup =
              (r['pickupLocation'] as Map?)?['address']?.toString() ?? '—';
          final dest =
              (r['destination'] as Map?)?['address']?.toString() ?? '—';
          final stat = r['status']?.toString() ?? '—';
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            elevation: 0,
            shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
                side: const BorderSide(color: AppTheme.border)),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(children: [
                      Expanded(
                          child: Text('$crop  —  $qty $unit',
                              style: const TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                  color: AppTheme.textPrimary))),
                      StatusBadge(stat),
                    ]),
                    const SizedBox(height: 4),
                    Text('$pickup → $dest',
                        style: const TextStyle(
                            fontSize: 11, color: AppTheme.textSecondary),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis),
                  ]),
            ),
          );
        },
      ),
    );
  }
}
