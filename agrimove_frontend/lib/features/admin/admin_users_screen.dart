import 'package:flutter/material.dart';
import '../../core/auth_service.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';

class AdminUsersScreen extends StatefulWidget {
  const AdminUsersScreen({super.key});
  @override
  State<AdminUsersScreen> createState() => _State();
}

class _State extends State<AdminUsersScreen> {
  List<Map<String, dynamic>> _users = [];
  bool _loading = true;
  String? _error;
  int _page = 1;
  int _total = 0;
  String? _roleFilter;
  String? _statusFilter;
  String _search = '';
  final _searchCtrl = TextEditingController();
  String? _myRole;

  static const _roles = [
    'FARMER',
    'BUYER',
    'LOGISTICS_PROVIDER',
    'DRIVER',
    'ADMIN',
    'SUPER_ADMIN'
  ];
  static const _statuses = [
    'ACTIVE',
    'INACTIVE',
    'SUSPENDED',
    'PENDING_VERIFICATION'
  ];

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    _myRole = await AuthService.getRole();
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await AdminService.listUsers(
      role: _roleFilter,
      status: _statusFilter,
      search: _search.isEmpty ? null : _search,
      page: _page,
    );
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _users = AdminService.extractList(res);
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

  Future<void> _updateStatus(Map<String, dynamic> user, String status) async {
    final reason = await _reasonDialog('Change status to $status');
    if (reason == null) return;
    final res = await AdminService.updateUserStatus(
        user['_id'].toString(), status,
        reason: reason.isNotEmpty ? reason : null);
    if (!mounted) return;
    if (res['ok'] == true) {
      _snack('Status updated to $status', AppTheme.primary);
      _load();
    } else {
      _snack(res['message']?.toString() ?? 'Failed', AppTheme.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      body: Column(children: [
        _buildHeader(),
        _buildFilters(),
        Expanded(child: _buildList()),
      ]),
    );
  }

  Widget _buildHeader() {
    return Container(
      color: AppTheme.surface,
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Icon(Icons.people_outline,
              size: 18, color: AppTheme.adminColor),
          const SizedBox(width: 8),
          Text('Users ($_total)',
              style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary)),
        ]),
        const SizedBox(height: 10),
        TextField(
          controller: _searchCtrl,
          decoration: InputDecoration(
            hintText: 'Search name, email, phone…',
            prefixIcon: const Icon(Icons.search, size: 18),
            suffixIcon: _search.isNotEmpty
                ? IconButton(
                    icon: const Icon(Icons.clear, size: 16),
                    onPressed: () {
                      _searchCtrl.clear();
                      setState(() => _search = '');
                      _load();
                    })
                : null,
            isDense: true,
            contentPadding: const EdgeInsets.symmetric(vertical: 8),
          ),
          onSubmitted: (v) {
            setState(() {
              _search = v.trim();
              _page = 1;
            });
            _load();
          },
          onChanged: (v) {
            if (v.isEmpty) {
              setState(() => _search = '');
              _load();
            }
          },
        ),
        const SizedBox(height: 8),
      ]),
    );
  }

  Widget _buildFilters() {
    return Container(
      color: AppTheme.surface,
      child: Column(children: [
        _filterRow('Role', [null, ..._roles], _roleFilter, (v) {
          setState(() {
            _roleFilter = v;
            _page = 1;
          });
          _load();
        }),
        _filterRow('Status', [null, ..._statuses], _statusFilter, (v) {
          setState(() {
            _statusFilter = v;
            _page = 1;
          });
          _load();
        }),
        const Divider(height: 1, color: AppTheme.border),
      ]),
    );
  }

  Widget _filterRow(String label, List<String?> opts, String? selected,
      void Function(String?) onSel) {
    return SizedBox(
      height: 40,
      child: Row(children: [
        const SizedBox(width: 16),
        Text('$label: ',
            style:
                const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
        Expanded(
            child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(vertical: 6),
          itemCount: opts.length,
          separatorBuilder: (_, __) => const SizedBox(width: 6),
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
                  v ?? 'All',
                  style: TextStyle(
                      fontSize: 11,
                      color: sel ? Colors.white : AppTheme.textPrimary),
                )),
              ),
            );
          },
        )),
      ]),
    );
  }

  Widget _buildList() {
    if (_loading) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.adminColor));
    }
    if (_error != null) return ErrorState(message: _error!, onRetry: _load);
    if (_users.isEmpty) {
      return const EmptyState(
        icon: Icons.person_off_outlined,
        title: 'No users found',
        subtitle: 'Try adjusting your filters.',
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      color: AppTheme.adminColor,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _users.length + (_total > _users.length ? 1 : 0),
        itemBuilder: (_, i) {
          if (i == _users.length) {
            return TextButton(
              onPressed: () {
                setState(() => _page++);
                _load();
              },
              child: const Text('Load more'),
            );
          }
          final u = _users[i];
          return _UserTile(
            user: u,
            myRole: _myRole,
            onStatus: _updateStatus,
          );
        },
      ),
    );
  }

  Future<String?> _reasonDialog(String title) async {
    final ctrl = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (_) => AlertDialog(
        title: Text(title),
        content: TextField(
            controller: ctrl,
            maxLines: 2,
            decoration: const InputDecoration(
                hintText: 'Reason (optional)', border: OutlineInputBorder())),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel')),
          ElevatedButton(
              onPressed: () => Navigator.pop(context, ctrl.text),
              child: const Text('Confirm')),
        ],
      ),
    );
  }

  void _snack(String msg, Color c) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(msg),
        backgroundColor: c,
        behavior: SnackBarBehavior.floating));
  }
}

class _UserTile extends StatelessWidget {
  final Map<String, dynamic> user;
  final String? myRole;
  final Future<void> Function(Map<String, dynamic>, String) onStatus;
  const _UserTile(
      {required this.user, required this.myRole, required this.onStatus});

  @override
  Widget build(BuildContext context) {
    final name = user['fullName']?.toString() ?? '—';
    final email = user['email']?.toString() ?? '—';
    final role = user['role']?.toString() ?? '—';
    final status = user['status']?.toString() ?? '—';
    final isVerified = user['isEmailVerified'] == true;

    // ADMIN cannot change SUPER_ADMIN status
    final canChangeStatus = myRole == 'SUPER_ADMIN' || role != 'SUPER_ADMIN';

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      elevation: 0,
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(10),
          side: const BorderSide(color: AppTheme.border)),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            CircleAvatar(
              radius: 18,
              backgroundColor: const Color(0xFFF5F3FF),
              child: Text(name.isNotEmpty ? name[0].toUpperCase() : '?',
                  style: const TextStyle(
                      fontSize: 14,
                      color: AppTheme.adminColor,
                      fontWeight: FontWeight.bold)),
            ),
            const SizedBox(width: 10),
            Expanded(
                child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(name,
                    style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppTheme.textPrimary)),
                Text(email,
                    style: const TextStyle(
                        fontSize: 11, color: AppTheme.textSecondary)),
              ],
            )),
            StatusBadge(status),
          ]),
          const SizedBox(height: 8),
          Row(children: [
            _chip(Icons.badge_outlined, role.replaceAll('_', ' ')),
            const SizedBox(width: 10),
            _chip(
                isVerified
                    ? Icons.verified_outlined
                    : Icons.mark_email_unread_outlined,
                isVerified ? 'Verified' : 'Unverified'),
            const Spacer(),
            if (canChangeStatus)
              PopupMenuButton<String>(
                icon: const Icon(Icons.more_vert,
                    size: 18, color: AppTheme.textSecondary),
                onSelected: (s) => onStatus(user, s),
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'ACTIVE', child: Text('Set Active')),
                  PopupMenuItem(value: 'INACTIVE', child: Text('Set Inactive')),
                  PopupMenuItem(value: 'SUSPENDED', child: Text('Suspend')),
                ],
              ),
          ]),
        ]),
      ),
    );
  }

  Widget _chip(IconData icon, String label) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: AppTheme.textSecondary),
          const SizedBox(width: 4),
          Text(label,
              style:
                  const TextStyle(fontSize: 11, color: AppTheme.textSecondary)),
        ],
      );
}
