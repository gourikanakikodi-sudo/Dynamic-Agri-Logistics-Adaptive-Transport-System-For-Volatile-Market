import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/quotation.dart';
import '../../models/transport_request.dart';
import '../../services/quotation_service.dart';
import '../../services/transport_request_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';
import '../quotation/quotation_detail_screen.dart';
import 'matching_results_screen.dart';
import 'booking_details_screen.dart';

class RequestDetailsScreen extends StatefulWidget {
  final String requestId;
  const RequestDetailsScreen({super.key, required this.requestId});
  @override
  State<RequestDetailsScreen> createState() => _State();
}

class _State extends State<RequestDetailsScreen> {
  TransportRequest? _request;
  bool _loading = true;
  String? _error;
  bool _cancelling = false;

  List<Quotation> _quotations = [];
  bool _loadingQuotations = false;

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
    final res = await TransportRequestService.getRequestById(widget.requestId);
    if (!mounted) return;
    if (res['ok'] == true) {
      final data = res['data'] as Map<String, dynamic>?;
      // Backend wraps single request as { request: {...} }
      final raw = (data?['request'] ?? data) as Map<String, dynamic>? ?? {};
      final req = TransportRequest.fromJson(raw);
      setState(() {
        _request = req;
        _loading = false;
      });
      // Load quotations for OPEN / MATCHED / BOOKED requests
      if (req.status == 'OPEN' ||
          req.status == 'MATCHED' ||
          req.status == 'BOOKED') {
        _loadQuotations(req.id);
      }
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  Future<void> _loadQuotations(String requestId) async {
    setState(() => _loadingQuotations = true);
    final res = await QuotationService.listForRequest(requestId);
    if (!mounted) return;
    setState(() {
      _quotations = QuotationService.parseList(res);
      _loadingQuotations = false;
    });
  }

  Future<void> _submit() async {
    final res = await TransportRequestService.submitRequest(widget.requestId);
    if (!mounted) return;
    if (res['ok'] == true) {
      _load();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(res['message']?.toString() ?? 'Submit failed'),
        backgroundColor: AppTheme.error,
      ));
    }
  }

  Future<void> _cancel() async {
    setState(() => _cancelling = true);
    final res = await TransportRequestService.cancelRequest(widget.requestId);
    if (!mounted) return;
    setState(() => _cancelling = false);
    if (res['ok'] == true) {
      _load();
      Navigator.of(context).pop(true);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(res['message']?.toString() ?? 'Cancel failed')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: const Text('Request Details'),
        backgroundColor: AppTheme.surface,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorState(message: _error!, onRetry: _load)
              : _buildDetails(),
    );
  }

  Widget _buildDetails() {
    final req = _request!;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Status header
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
              color: AppTheme.surface,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.border)),
          child:
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            Text(req.cropName ?? 'Unknown',
                style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary)),
            StatusBadge(req.status),
          ]),
        ),
        const SizedBox(height: 16),
        _card('Crop & Load', [
          _info('Crop', req.cropName ?? '—'),
          _info('Category', req.cropCategory ?? '—'),
          _info('Perishability', req.perishabilityLevel ?? '—'),
          _info('Quantity', '${req.quantityTonnes} ${req.unit}'),
        ]),
        const SizedBox(height: 12),
        _card('Route', [
          _info('Pickup', req.pickupLocation.display),
          _info('Destination', req.destination.display),
        ]),
        const SizedBox(height: 12),
        _card('Schedule', [
          _info('Pickup Time', _fmt(req.requestedPickupTime)),
          _info('Deadline', _fmt(req.deliveryDeadline)),
        ]),
        if (req.preferredVehicleType != null ||
            req.budgetMax != null ||
            req.specialRequirements != null) ...[
          const SizedBox(height: 12),
          _card('Preferences', [
            if (req.preferredVehicleType != null)
              _info('Vehicle', req.preferredVehicleType!),
            if (req.budgetMax != null) _info('Budget', '₹${req.budgetMax}'),
            if (req.specialRequirements != null)
              _info('Reqs', req.specialRequirements!),
          ]),
        ],
        const SizedBox(height: 24),
        _buildActions(req),
        const SizedBox(height: 16),
        if (req.status == 'OPEN' ||
            req.status == 'MATCHED' ||
            req.status == 'BOOKED')
          _buildQuotationsSection(),
        const SizedBox(height: 20),
      ]),
    );
  }

  Widget _buildActions(TransportRequest req) {
    final status = req.status;
    return Column(children: [
      if (status == 'DRAFT')
        _btn('Submit Request', Icons.send_outlined, AppTheme.primary, _submit),
      if (status == 'OPEN' || status == 'MATCHED')
        _btn('View Vehicle Recommendations', Icons.search_outlined,
            const Color(0xFF7C3AED), () async {
          final changed = await Navigator.push<bool>(
              context,
              MaterialPageRoute(
                  builder: (_) => MatchingResultsScreen(requestId: req.id)));
          if (changed == true && mounted) _load();
        }),
      if (req.bookingId != null &&
          req.bookingId!.isNotEmpty &&
          status != 'CANCELLED')
        Padding(
          padding: const EdgeInsets.only(top: 10),
          child: _btn(
              'View Booking', Icons.receipt_outlined, const Color(0xFF2563EB),
              () async {
            final changed = await Navigator.push<bool>(
                context,
                MaterialPageRoute(
                    builder: (_) =>
                        BookingDetailsScreen(bookingId: req.bookingId!)));
            if (changed == true && mounted) _load();
          }),
        ),
      if (['DRAFT', 'OPEN', 'MATCHED'].contains(status))
        Padding(
          padding: const EdgeInsets.only(top: 10),
          child: _btn(
              'Cancel Request', Icons.cancel_outlined, AppTheme.error, _cancel,
              loading: _cancelling),
        ),
    ]);
  }

  // ── Quotations section ─────────────────────────────────────────────────────

  Widget _buildQuotationsSection() {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          const Text('Quotations',
              style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textSecondary)),
          if (_loadingQuotations)
            const SizedBox(
                width: 16,
                height: 16,
                child: CircularProgressIndicator(strokeWidth: 2)),
        ]),
        const SizedBox(height: 10),
        if (!_loadingQuotations && _quotations.isEmpty)
          const Text(
            'No quotations received yet.',
            style: TextStyle(fontSize: 13, color: AppTheme.textSecondary),
          )
        else
          ..._quotations.map((q) => _QuotationTile(
                quotation: q,
                onTap: () async {
                  final changed = await Navigator.push<bool>(
                    context,
                    MaterialPageRoute(
                      builder: (_) => QuotationDetailScreen(
                        quotationId: q.id,
                        role: 'farmer',
                      ),
                    ),
                  );
                  if (changed == true && mounted) _load();
                },
              )),
      ]),
    );
  }

  Widget _btn(String label, IconData icon, Color color, VoidCallback onTap,
          {bool loading = false}) =>
      SizedBox(
        width: double.infinity,
        height: 50,
        child: ElevatedButton.icon(
          onPressed: loading ? null : onTap,
          icon: loading
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(
                      color: Colors.white, strokeWidth: 2))
              : Icon(icon, size: 18),
          label: Text(label),
          style: ElevatedButton.styleFrom(backgroundColor: color),
        ),
      );

  Widget _card(String title, List<Widget> rows) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
            color: AppTheme.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppTheme.border)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title,
              style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textSecondary)),
          const SizedBox(height: 10),
          ...rows,
        ]),
      );

  Widget _info(String k, String v) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
              width: 100,
              child: Text(k,
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textSecondary))),
          Expanded(
              child: Text(v,
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textPrimary))),
        ]),
      );

  String _fmt(DateTime dt) =>
      '${dt.day}/${dt.month}/${dt.year}  ${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
}

// ── Quotation tile used inside RequestDetailsScreen ───────────────────────────

class _QuotationTile extends StatelessWidget {
  final Quotation quotation;
  final VoidCallback onTap;
  const _QuotationTile({required this.quotation, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final q = quotation;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: AppTheme.background,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: AppTheme.border),
        ),
        child: Row(children: [
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                q.provider.companyName ?? 'Provider',
                style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: AppTheme.textPrimary),
              ),
              const SizedBox(height: 2),
              Text(
                '₹${q.proposedPrice.toStringAsFixed(2)}',
                style: const TextStyle(fontSize: 13, color: Color(0xFF2563EB)),
              ),
            ]),
          ),
          StatusBadge(q.status),
          const SizedBox(width: 6),
          const Icon(Icons.chevron_right,
              size: 16, color: AppTheme.textSecondary),
        ]),
      ),
    );
  }
}
