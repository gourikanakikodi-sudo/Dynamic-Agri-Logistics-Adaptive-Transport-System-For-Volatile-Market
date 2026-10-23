import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import 'admin_shared.dart';

class AdminCropsScreen extends StatefulWidget {
  const AdminCropsScreen({super.key});
  @override
  State<AdminCropsScreen> createState() => _State();
}

class _State extends State<AdminCropsScreen> {
  List<Map<String, dynamic>> _crops = [];
  bool _loading = true;
  String? _error;
  int _total = 0;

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
    final res = await AdminService.listCrops(limit: 100);
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _crops = AdminService.extractList(res);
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

  Future<void> _toggleActive(Map<String, dynamic> crop) async {
    final currentActive = crop['isActive'] as bool? ?? true;
    final newActive = !currentActive;
    final action = newActive ? 'Activate' : 'Deactivate';
    final ok = await showDialog<bool>(
          context: context,
          builder: (_) => AlertDialog(
            title: Text('$action "${crop['name']}"?'),
            content: newActive
                ? const Text('This crop will be visible to farmers.')
                : const Text('Farmers will no longer see this crop. '
                    'Existing transport requests are not affected.'),
            actions: [
              TextButton(
                  onPressed: () => Navigator.pop(context, false),
                  child: const Text('Cancel')),
              ElevatedButton(
                onPressed: () => Navigator.pop(context, true),
                style: ElevatedButton.styleFrom(
                    backgroundColor:
                        newActive ? AppTheme.primary : AppTheme.error),
                child: Text(action),
              ),
            ],
          ),
        ) ??
        false;
    if (!ok) return;
    final res = await AdminService.updateCrop(
        crop['_id'].toString(), {'isActive': newActive});
    if (!mounted) return;
    if (res['ok'] == true) {
      _snack(
          'Crop ${newActive ? "activated" : "deactivated"}.', AppTheme.primary);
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
        adminHdr('Crops ($_total)', Icons.grass_outlined),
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
    if (_crops.isEmpty) {
      return const EmptyState(
          icon: Icons.grass_outlined,
          title: 'No crops',
          subtitle: 'Run node src/utils/seedCrops.js to seed crops.');
    }
    return RefreshIndicator(
      onRefresh: _load,
      color: AppTheme.adminColor,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _crops.length,
        itemBuilder: (_, i) {
          final c = _crops[i];
          final name = c['name']?.toString() ?? '—';
          final cat = c['category']?.toString() ?? '—';
          final perish = c['perishabilityLevel']?.toString() ?? '—';
          final active = c['isActive'] as bool? ?? true;
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            elevation: 0,
            shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
                side: const BorderSide(color: AppTheme.border)),
            child: ListTile(
              dense: true,
              leading: Container(
                width: 10,
                height: 10,
                margin: const EdgeInsets.only(top: 5),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: active ? AppTheme.primary : AppTheme.textHint,
                ),
              ),
              title: Text(name,
                  style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w500,
                      color: AppTheme.textPrimary)),
              subtitle: Text('$cat  •  $perish',
                  style: const TextStyle(
                      fontSize: 11, color: AppTheme.textSecondary)),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                StatusBadge(active ? 'ACTIVE' : 'INACTIVE'),
                const SizedBox(width: 8),
                GestureDetector(
                  onTap: () => _toggleActive(c),
                  child: Icon(
                    active ? Icons.toggle_on : Icons.toggle_off,
                    size: 28,
                    color: active ? AppTheme.primary : AppTheme.textHint,
                  ),
                ),
              ]),
            ),
          );
        },
      ),
    );
  }

  void _snack(String msg, Color col) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(msg),
        backgroundColor: col,
        behavior: SnackBarBehavior.floating));
  }
}
