import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/quotation.dart';
import '../../models/transport_request.dart';
import '../../services/logistics_service.dart';
import '../../services/quotation_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';
import '../quotation/quotation_create_screen.dart';
import '../quotation/quotation_detail_screen.dart';

class ProviderRequestsScreen extends StatefulWidget {
  const ProviderRequestsScreen({super.key});

  @override
  State<ProviderRequestsScreen> createState() => _ProviderRequestsScreenState();
}

class _ProviderRequestsScreenState extends State<ProviderRequestsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tab;

  List<TransportRequest> _open = [];
  List<TransportRequest> _matched = [];
  List<Quotation> _quotations = [];
  bool _loadingOpen = true;
  bool _loadingMatched = true;
  bool _loadingQuotations = true;
  String? _errorOpen;
  String? _errorMatched;
  String? _errorQuotations;

  @override
  void initState() {
    super.initState();
    _tab = TabController(length: 3, vsync: this);
    _loadOpen();
    _loadMatched();
    _loadQuotations();
  }

  @override
  void dispose() {
    _tab.dispose();
    super.dispose();
  }

  Future<void> _loadOpen() async {
    setState(() {
      _loadingOpen = true;
      _errorOpen = null;
    });
    final res = await LogisticsService.getOpenRequests();
    if (!mounted) return;
    if (res['ok'] == true) {
      final data = res['data'] as Map<String, dynamic>?;
      final raw = (data?['data'] ?? []) as List;
      setState(() {
        _open = raw
            .map((e) => TransportRequest.fromJson(e as Map<String, dynamic>))
            .toList();
        _loadingOpen = false;
      });
    } else {
      setState(() {
        _errorOpen = res['message']?.toString();
        _loadingOpen = false;
      });
    }
  }

  Future<void> _loadMatched() async {
    setState(() {
      _loadingMatched = true;
      _errorMatched = null;
    });
    final res = await LogisticsService.getMatchedRequests();
    if (!mounted) return;
    if (res['ok'] == true) {
      final data = res['data'] as Map<String, dynamic>?;
      final raw = (data?['data'] ?? []) as List;
      setState(() {
        _matched = raw
            .map((e) => TransportRequest.fromJson(e as Map<String, dynamic>))
            .toList();
        _loadingMatched = false;
      });
    } else {
      setState(() {
        _errorMatched = res['message']?.toString();
        _loadingMatched = false;
      });
    }
  }

  Future<void> _loadQuotations() async {
    setState(() {
      _loadingQuotations = true;
      _errorQuotations = null;
    });
    final res = await QuotationService.listMyQuotations();
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _quotations = QuotationService.parseList(res);
        _loadingQuotations = false;
      });
    } else {
      setState(() {
        _errorQuotations = res['message']?.toString();
        _loadingQuotations = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      body: Column(
        children: [
          _buildHeader(),
          TabBar(
            controller: _tab,
            labelColor: const Color(0xFF2563EB),
            unselectedLabelColor: AppTheme.textSecondary,
            indicatorColor: const Color(0xFF2563EB),
            tabs: [
              Tab(text: 'Open (${_open.length})'),
              Tab(text: 'Matched (${_matched.length})'),
              Tab(text: 'My Quotes (${_quotations.length})'),
            ],
          ),
          Expanded(
            child: TabBarView(
              controller: _tab,
              children: [
                _buildList(
                  loading: _loadingOpen,
                  error: _errorOpen,
                  items: _open,
                  onRefresh: _loadOpen,
                  emptyMsg: 'No open transport requests right now.',
                ),
                _buildList(
                  loading: _loadingMatched,
                  error: _errorMatched,
                  items: _matched,
                  onRefresh: _loadMatched,
                  emptyMsg: 'No matched requests yet.',
                ),
                _buildQuotationsList(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHeader() {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
      color: AppTheme.surface,
      child: const Row(
        children: [
          Icon(Icons.inbox_outlined, size: 20, color: Color(0xFF2563EB)),
          SizedBox(width: 8),
          Text('Transport Requests',
              style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary)),
        ],
      ),
    );
  }

  Widget _buildList({
    required bool loading,
    required String? error,
    required List<TransportRequest> items,
    required Future<void> Function() onRefresh,
    required String emptyMsg,
  }) {
    if (loading) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.primary));
    }
    if (error != null) return ErrorState(message: error, onRetry: onRefresh);
    if (items.isEmpty) {
      return EmptyState(
        icon: Icons.inbox_outlined,
        title: 'No requests',
        subtitle: emptyMsg,
      );
    }
    return RefreshIndicator(
      onRefresh: onRefresh,
      color: AppTheme.primary,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: items.length,
        itemBuilder: (_, i) => _RequestCard(request: items[i]),
      ),
    );
  }

  Widget _buildQuotationsList() {
    if (_loadingQuotations) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.primary));
    }
    if (_errorQuotations != null) {
      return ErrorState(
        message: _errorQuotations!,
        onRetry: _loadQuotations,
      );
    }
    if (_quotations.isEmpty) {
      return const EmptyState(
        icon: Icons.request_quote_outlined,
        title: 'No quotations',
        subtitle: 'You have not submitted any quotations yet.',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadQuotations,
      color: AppTheme.primary,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _quotations.length,
        itemBuilder: (_, i) => _ProviderQuotationCard(
          quotation: _quotations[i],
          onUpdated: () {
            _loadQuotations();
            _loadOpen();
            _loadMatched();
          },
        ),
      ),
    );
  }
}

// ── Request Card ────────────────────────────────────────────────────────────────

class _RequestCard extends StatefulWidget {
  final TransportRequest request;
  const _RequestCard({required this.request});

  @override
  State<_RequestCard> createState() => _RequestCardState();
}

class _RequestCardState extends State<_RequestCard> {
  Quotation? _myQuotation;
  bool _loadingQ = true; // fetching existing quotation

  @override
  void initState() {
    super.initState();
    _loadMyQuotation();
  }

  Future<void> _loadMyQuotation() async {
    setState(() => _loadingQ = true);
    // Provider sees only their own quotation server-side
    final res =
        await QuotationService.listForRequest(widget.request.id, limit: 1);
    if (!mounted) return;
    final list = QuotationService.parseList(res);
    // Find the most recent non-expired one if multiple existed
    final active = list.where((q) => !q.isExpired).toList();
    setState(() {
      _myQuotation = active.isNotEmpty ? active.first : null;
      _loadingQ = false;
    });
  }

  Future<void> _openCreate() async {
    final changed = await Navigator.push<bool>(
      context,
      MaterialPageRoute(
        builder: (_) => QuotationCreateScreen(request: widget.request),
      ),
    );
    if (changed == true && mounted) _loadMyQuotation();
  }

  Future<void> _openDetail(String quotationId) async {
    final changed = await Navigator.push<bool>(
      context,
      MaterialPageRoute(
        builder: (_) => QuotationDetailScreen(
          quotationId: quotationId,
          role: 'provider',
        ),
      ),
    );
    if (changed == true && mounted) _loadMyQuotation();
  }

  @override
  Widget build(BuildContext context) {
    final request = widget.request;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 0,
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: AppTheme.border)),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // ── Request header ──────────────────────────────────────────────
            Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: const Color(0xFFEFF6FF),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Icon(Icons.local_shipping_outlined,
                      size: 18, color: Color(0xFF2563EB)),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        request.cropName ?? 'Unknown Crop',
                        style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: AppTheme.textPrimary),
                      ),
                      Text(
                        '${request.quantityTonnes} ${request.unit}',
                        style: const TextStyle(
                            fontSize: 12, color: AppTheme.textSecondary),
                      ),
                    ],
                  ),
                ),
                StatusBadge(request.status),
              ],
            ),
            const SizedBox(height: 10),
            _LocationRow(
              icon: Icons.location_on_outlined,
              label: 'Pickup',
              value: request.pickupLocation.display,
            ),
            const SizedBox(height: 4),
            _LocationRow(
              icon: Icons.flag_outlined,
              label: 'Delivery',
              value: request.destination.display,
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 12,
              runSpacing: 4,
              children: [
                if (request.preferredVehicleType != null)
                  _Chip(Icons.category_outlined, request.preferredVehicleType!),
                if (request.budgetMax != null)
                  _Chip(Icons.currency_rupee,
                      '₹${request.budgetMax!.toStringAsFixed(0)}'),
                _Chip(Icons.calendar_today_outlined,
                    _fmtDate(request.requestedPickupTime)),
              ],
            ),
            const SizedBox(height: 10),
            const Divider(height: 1, color: AppTheme.border),
            const SizedBox(height: 10),
            // ── Quotation action ────────────────────────────────────────────
            _loadingQ
                ? const Center(
                    child: SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2)))
                : _myQuotation == null
                    ? _actionBtn(
                        'Submit Quotation',
                        Icons.send_outlined,
                        const Color(0xFF2563EB),
                        _openCreate,
                      )
                    : _existingQuotationRow(_myQuotation!),
          ],
        ),
      ),
    );
  }

  Widget _existingQuotationRow(Quotation q) {
    return GestureDetector(
      onTap: () => _openDetail(q.id),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: AppTheme.background,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: AppTheme.border),
        ),
        child: Row(children: [
          const Icon(Icons.request_quote_outlined,
              size: 15, color: Color(0xFF2563EB)),
          const SizedBox(width: 8),
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                'My Quotation — ₹${q.proposedPrice.toStringAsFixed(2)}',
                style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: AppTheme.textPrimary),
              ),
            ]),
          ),
          StatusBadge(q.status),
          const SizedBox(width: 4),
          const Icon(Icons.chevron_right,
              size: 16, color: AppTheme.textSecondary),
        ]),
      ),
    );
  }

  Widget _actionBtn(
          String label, IconData icon, Color color, VoidCallback onTap) =>
      SizedBox(
        width: double.infinity,
        height: 40,
        child: ElevatedButton.icon(
          onPressed: onTap,
          icon: Icon(icon, size: 16),
          label: Text(label, style: const TextStyle(fontSize: 13)),
          style: ElevatedButton.styleFrom(backgroundColor: color),
        ),
      );

  String _fmtDate(DateTime dt) {
    return '${dt.day.toString().padLeft(2, '0')}/'
        '${dt.month.toString().padLeft(2, '0')}/'
        '${dt.year}';
  }
}

class _LocationRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String? value;
  const _LocationRow({required this.icon, required this.label, this.value});

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 13, color: AppTheme.textSecondary),
        const SizedBox(width: 6),
        Text('$label: ',
            style:
                const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
        Expanded(
          child: Text(
            value ?? 'N/A',
            style: const TextStyle(fontSize: 12, color: AppTheme.textPrimary),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }
}

class _Chip extends StatelessWidget {
  final IconData icon;
  final String label;
  const _Chip(this.icon, this.label);

  @override
  Widget build(BuildContext context) {
    return Row(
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
}

// ── Provider Quotation Card ──────────────────────────────────────────────────

class _ProviderQuotationCard extends StatelessWidget {
  final Quotation quotation;
  final VoidCallback onUpdated;

  const _ProviderQuotationCard({
    required this.quotation,
    required this.onUpdated,
  });

  @override
  Widget build(BuildContext context) {
    final q = quotation;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 0,
      color: AppTheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: AppTheme.border),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () async {
          final changed = await Navigator.push<bool>(
            context,
            MaterialPageRoute(
              builder: (_) => QuotationDetailScreen(
                quotationId: q.id,
                role: 'provider',
              ),
            ),
          );
          if (changed == true) onUpdated();
        },
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      q.transportRequest.cropName ?? 'Agricultural Cargo',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                  ),
                  StatusBadge(q.status),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Offered: ₹${q.proposedPrice.toStringAsFixed(2)}',
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF2563EB),
                    ),
                  ),
                  Text(
                    'Submitted: ${q.createdAt.day}/${q.createdAt.month}/${q.createdAt.year}',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppTheme.textSecondary,
                    ),
                  ),
                ],
              ),
              if (q.notes.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  q.notes,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 13,
                    color: AppTheme.textSecondary,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
