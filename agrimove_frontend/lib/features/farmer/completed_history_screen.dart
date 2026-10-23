import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/transport_request.dart';
import '../../services/transport_request_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';
import 'request_details_screen.dart';

class CompletedHistoryScreen extends StatefulWidget {
  const CompletedHistoryScreen({super.key});
  @override
  State<CompletedHistoryScreen> createState() => _State();
}

class _State extends State<CompletedHistoryScreen> {
  List<TransportRequest> _items = [];
  bool _loading = true;
  String? _error;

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
        await TransportRequestService.getMyRequests(status: 'DELIVERED');
    if (!mounted) return;
    if (res['ok'] == true) {
      final list =
          (res['data'] as Map<String, dynamic>?)?['data'] as List<dynamic>? ??
              [];
      setState(() {
        _items = list
            .map((e) => TransportRequest.fromJson(e as Map<String, dynamic>))
            .toList();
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
      appBar: AppBar(
          title: const Text('Completed Deliveries'),
          backgroundColor: AppTheme.surface),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorState(message: _error!, onRetry: _load)
              : _items.isEmpty
                  ? const EmptyState(
                      icon: Icons.local_shipping_outlined,
                      title: 'No completed deliveries',
                      subtitle: 'Your completed deliveries will appear here.',
                    )
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.all(16),
                        itemCount: _items.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 10),
                        itemBuilder: (_, i) {
                          final r = _items[i];
                          return InkWell(
                            borderRadius: BorderRadius.circular(12),
                            onTap: () => Navigator.push(
                                context,
                                MaterialPageRoute(
                                    builder: (_) =>
                                        RequestDetailsScreen(requestId: r.id))),
                            child: Container(
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                  color: AppTheme.surface,
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(color: AppTheme.border)),
                              child: Row(children: [
                                Container(
                                  width: 44,
                                  height: 44,
                                  decoration: const BoxDecoration(
                                      color: AppTheme.primaryLight,
                                      shape: BoxShape.circle),
                                  child: const Icon(Icons.check_circle,
                                      color: AppTheme.primary, size: 24),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                    child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                      Text(r.cropName ?? '—',
                                          style: const TextStyle(
                                              fontWeight: FontWeight.w600,
                                              fontSize: 14,
                                              color: AppTheme.textPrimary)),
                                      const SizedBox(height: 3),
                                      Text(
                                          '${r.pickupLocation.display} → ${r.destination.display}',
                                          style: const TextStyle(
                                              fontSize: 11,
                                              color: AppTheme.textSecondary),
                                          overflow: TextOverflow.ellipsis),
                                      const SizedBox(height: 3),
                                      Text(
                                          '${r.quantityTonnes} ${r.unit}  •  ${r.createdAt.day}/${r.createdAt.month}/${r.createdAt.year}',
                                          style: const TextStyle(
                                              fontSize: 11,
                                              color: AppTheme.textSecondary)),
                                    ])),
                                StatusBadge(r.status),
                              ]),
                            ),
                          );
                        },
                      ),
                    ),
    );
  }
}
