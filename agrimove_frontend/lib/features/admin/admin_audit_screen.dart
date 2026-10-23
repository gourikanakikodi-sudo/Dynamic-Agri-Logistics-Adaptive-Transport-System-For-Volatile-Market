import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import 'admin_shared.dart';

class AdminAuditScreen extends StatefulWidget {
  const AdminAuditScreen({super.key});
  @override
  State<AdminAuditScreen> createState() => _State();
}

class _State extends State<AdminAuditScreen> {
  List<Map<String, dynamic>> _logs = [];
  bool _loading = true;
  String? _error;
  int _total = 0;
  int _page = 1;
  String? _roleFilter;
  String? _eventFilter;

  static const _roles = [
    'ADMIN',
    'SUPER_ADMIN',
    'LOGISTICS_PROVIDER',
    'DRIVER',
    'FARMER',
    'BUYER',
  ];
  static const _events = [
    'USER_REGISTERED',
    'USER_LOGIN',
    'USER_STATUS_CHANGED',
    'USER_DELETED',
    'PROVIDER_VERIFIED',
    'PROVIDER_REJECTED',
    'PROVIDER_SUSPENDED',
    'DRIVER_CREATED',
    'DRIVER_STATUS_CHANGED',
    'VEHICLE_CREATED',
    'VEHICLE_STATUS_CHANGED',
    'TRIP_STATUS_CHANGED',
    'BOOKING_CONFIRMED',
    'BOOKING_REJECTED',
  ];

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
    final res = await AdminService.getAuditLogs(
      actorRole: _roleFilter,
      eventType: _eventFilter,
      page: _page,
      limit: 30,
    );
    if (!mounted) return;
    if (res['ok'] == true) {
      final data = res['data'] as Map<String, dynamic>?;
      final raw = (data?['logs'] ?? []) as List;
      setState(() {
        _logs = raw.cast<Map<String, dynamic>>();
        _total = (data?['total'] as num?)?.toInt() ?? _logs.length;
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
        adminHdr('Audit Logs ($_total)', Icons.history_edu_outlined),
        _buildFilter('Role', [null, ..._roles], _roleFilter, (v) {
          setState(() {
            _roleFilter = v;
            _page = 1;
          });
          _load();
        }),
        _buildFilter('Event', [null, ..._events], _eventFilter, (v) {
          setState(() {
            _eventFilter = v;
            _page = 1;
          });
          _load();
        }),
        const Divider(height: 1, color: AppTheme.border),
        Expanded(child: _buildList()),
      ]),
    );
  }

  Widget _buildFilter(String label, List<String?> opts, String? selected,
      void Function(String?) onSel) {
    return Container(
      color: AppTheme.surface,
      height: 38,
      child: Row(children: [
        const SizedBox(width: 14),
        Text('$label: ',
            style:
                const TextStyle(fontSize: 11, color: AppTheme.textSecondary)),
        Expanded(
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(vertical: 5),
            itemCount: opts.length,
            separatorBuilder: (_, __) => const SizedBox(width: 5),
            itemBuilder: (_, i) {
              final v = opts[i];
              final sel = selected == v;
              return GestureDetector(
                onTap: () => onSel(v),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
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
                        fontSize: 10,
                        color: sel ? Colors.white : AppTheme.textPrimary),
                  )),
                ),
              );
            },
          ),
        ),
      ]),
    );
  }

  Widget _buildList() {
    if (_loading) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.adminColor));
    }
    if (_error != null) return ErrorState(message: _error!, onRetry: _load);
    if (_logs.isEmpty) {
      return const EmptyState(
        icon: Icons.history_edu_outlined,
        title: 'No audit logs',
        subtitle: 'No activity matches the current filter.',
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      color: AppTheme.adminColor,
      child: ListView.builder(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        itemCount: _logs.length + (_total > _logs.length ? 1 : 0),
        itemBuilder: (_, i) {
          if (i == _logs.length) {
            return TextButton(
              onPressed: () {
                setState(() => _page++);
                _load();
              },
              child: const Text('Load more'),
            );
          }
          return _AuditTile(log: _logs[i]);
        },
      ),
    );
  }
}

class _AuditTile extends StatelessWidget {
  final Map<String, dynamic> log;
  const _AuditTile({required this.log});

  @override
  Widget build(BuildContext context) {
    final event = log['eventType']?.toString() ?? '—';
    final desc = log['description']?.toString() ?? '—';
    final role = log['actorRole']?.toString() ?? '—';
    final ts = log['createdAt']?.toString() ?? '';
    final (Color fg, Color bg) = _colour(event);

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppTheme.border),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: 8,
          height: 8,
          margin: const EdgeInsets.only(top: 5),
          decoration: BoxDecoration(color: fg, shape: BoxShape.circle),
        ),
        const SizedBox(width: 10),
        Expanded(
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                    color: bg, borderRadius: BorderRadius.circular(6)),
                child: Text(event.replaceAll('_', ' '),
                    style: TextStyle(
                        fontSize: 10, fontWeight: FontWeight.w700, color: fg)),
              ),
              const SizedBox(width: 8),
              Text(role,
                  style: const TextStyle(
                      fontSize: 10, color: AppTheme.textSecondary)),
              const Spacer(),
              Text(_fmt(ts),
                  style:
                      const TextStyle(fontSize: 10, color: AppTheme.textHint)),
            ]),
            const SizedBox(height: 4),
            Text(desc,
                style:
                    const TextStyle(fontSize: 12, color: AppTheme.textPrimary),
                maxLines: 2,
                overflow: TextOverflow.ellipsis),
          ]),
        ),
      ]),
    );
  }

  (Color, Color) _colour(String e) {
    if (e.contains('DELETED') ||
        e.contains('SUSPENDED') ||
        e.contains('REJECTED') ||
        e.contains('CANCELLED')) {
      return (AppTheme.error, const Color(0xFFFEF2F2));
    }
    if (e.contains('CREATED') ||
        e.contains('REGISTERED') ||
        e.contains('VERIFIED') ||
        e.contains('CONFIRMED')) {
      return (AppTheme.primary, AppTheme.primaryLight);
    }
    if (e.contains('STATUS') || e.contains('UPDATED')) {
      return (const Color(0xFF2563EB), const Color(0xFFEFF6FF));
    }
    return (AppTheme.textSecondary, const Color(0xFFF3F4F6));
  }

  String _fmt(String iso) {
    try {
      final d = DateTime.parse(iso).toLocal();
      return '${d.day.toString().padLeft(2, '0')}/'
          '${d.month.toString().padLeft(2, '0')}/${d.year}  '
          '${d.hour.toString().padLeft(2, '0')}:'
          '${d.minute.toString().padLeft(2, '0')}';
    } catch (_) {
      return iso.length > 16 ? iso.substring(0, 16) : iso;
    }
  }
}
