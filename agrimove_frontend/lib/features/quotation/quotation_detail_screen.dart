import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/quotation.dart';
import '../../services/quotation_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';

/// Shared quotation detail screen.
/// [role] must be passed so the correct action buttons are shown:
///   'farmer' (or 'buyer') → Accept / Reject
///   'provider'            → Withdraw / Delete (PENDING only)
class QuotationDetailScreen extends StatefulWidget {
  final String quotationId;
  final String role; // 'farmer' | 'buyer' | 'provider'

  const QuotationDetailScreen({
    super.key,
    required this.quotationId,
    required this.role,
  });

  @override
  State<QuotationDetailScreen> createState() => _State();
}

class _State extends State<QuotationDetailScreen> {
  Quotation? _quotation;
  bool _loading = true;
  String? _error;
  bool _actioning = false;
  bool _changed = false;

  bool get _isFarmer => widget.role == 'farmer' || widget.role == 'buyer';
  bool get _isProvider => widget.role == 'provider';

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
    final res = await QuotationService.getQuotationById(widget.quotationId);
    if (!mounted) return;
    if (res['ok'] == true) {
      final q = QuotationService.parseSingle(res);
      setState(() {
        _quotation = q;
        _loading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  Future<void> _changeStatus(String newStatus, {String? reason}) async {
    setState(() => _actioning = true);
    final res = await QuotationService.updateStatus(
      widget.quotationId,
      newStatus,
      reason: reason,
    );
    if (!mounted) return;
    setState(() => _actioning = false);
    if (res['ok'] == true) {
      _changed = true;
      _load();
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text('Quotation ${newStatus.toLowerCase()}.'),
        backgroundColor: AppTheme.primary,
      ));
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(res['message']?.toString() ?? 'Action failed'),
        backgroundColor: AppTheme.error,
      ));
    }
  }

  Future<void> _delete() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Delete Quotation'),
        content: const Text(
            'Are you sure you want to permanently delete this quotation?'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel')),
          TextButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Delete',
                  style: TextStyle(color: AppTheme.error))),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    setState(() => _actioning = true);
    final res = await QuotationService.deleteQuotation(widget.quotationId);
    if (!mounted) return;
    setState(() => _actioning = false);
    if (res['ok'] == true) {
      Navigator.of(context).pop(true); // signal parent to refresh
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(res['message']?.toString() ?? 'Delete failed'),
        backgroundColor: AppTheme.error,
      ));
    }
  }

  Future<void> _confirmStatusAction(String newStatus) async {
    String? reason;
    if (newStatus == 'REJECTED') {
      reason = await _promptReason('Reason for rejection (optional)');
    } else if (newStatus == 'WITHDRAWN') {
      reason = await _promptReason('Reason for withdrawal (optional)');
    }
    await _changeStatus(newStatus, reason: reason);
  }

  Future<String?> _promptReason(String hint) async {
    final ctrl = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (_) => AlertDialog(
        title: Text(hint),
        content: TextField(
          controller: ctrl,
          maxLines: 3,
          decoration: InputDecoration(hintText: hint),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Skip')),
          ElevatedButton(
              onPressed: () => Navigator.pop(context, ctrl.text.trim()),
              child: const Text('Confirm')),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        Navigator.of(context).pop(_changed);
      },
      child: Scaffold(
        backgroundColor: AppTheme.background,
        appBar: AppBar(
          title: const Text('Quotation Details'),
          backgroundColor: AppTheme.surface,
          leading: BackButton(
            onPressed: () => Navigator.of(context).pop(_changed),
          ),
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? ErrorState(message: _error!, onRetry: _load)
                : _buildBody(),
      ),
    );
  }

  Widget _buildBody() {
    final q = _quotation!;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // ── Status header ───────────────────────────────────────────────────
        _statusHeader(q),
        const SizedBox(height: 16),

        // ── Price & dates ───────────────────────────────────────────────────
        _card('Quotation', [
          _info('Proposed Price', '₹${q.proposedPrice.toStringAsFixed(2)}'),
          if (q.estimatedPickupDate != null)
            _info('Est. Pickup', _fmtDate(q.estimatedPickupDate!)),
          if (q.estimatedDeliveryDate != null)
            _info('Est. Delivery', _fmtDate(q.estimatedDeliveryDate!)),
          if (q.notes.isNotEmpty) _info('Notes', q.notes),
        ]),
        const SizedBox(height: 12),

        // ── Transport request summary ───────────────────────────────────────
        _card('Transport Request', [
          _info('Crop', q.transportRequest.cropName ?? '—'),
          if (q.transportRequest.status != null)
            _info('Request Status', q.transportRequest.status!),
          if (q.transportRequest.pickupDisplay != null)
            _info('Pickup', q.transportRequest.pickupDisplay!),
          if (q.transportRequest.destinationDisplay != null)
            _info('Destination', q.transportRequest.destinationDisplay!),
        ]),
        const SizedBox(height: 12),

        // ── Provider summary ────────────────────────────────────────────────
        _card('Provider', [
          _info('Company', q.provider.companyName ?? '—'),
          if (q.provider.contactEmail != null)
            _info('Email', q.provider.contactEmail!),
          if (q.provider.contactPhone != null)
            _info('Phone', q.provider.contactPhone!),
        ]),
        const SizedBox(height: 12),

        // ── Timestamps ──────────────────────────────────────────────────────
        _card('Timeline', [
          _info('Submitted', _fmtDate(q.createdAt)),
          _info('Updated', _fmtDate(q.updatedAt)),
        ]),

        const SizedBox(height: 24),
        _buildActions(q),
        const SizedBox(height: 20),
      ]),
    );
  }

  Widget _statusHeader(Quotation q) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              q.provider.companyName ?? 'Quotation',
              style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary),
            ),
          ),
          StatusBadge(q.status),
        ],
      ),
    );
  }

  Widget _buildActions(Quotation q) {
    if (_actioning) {
      return const Center(child: CircularProgressIndicator());
    }

    final buttons = <Widget>[];

    // Farmer: accept or reject a PENDING quotation
    if (_isFarmer && q.isPending) {
      buttons.add(_actionBtn(
        'Accept Quotation',
        Icons.check_circle_outline,
        AppTheme.primary,
        () => _confirmStatusAction('ACCEPTED'),
      ));
      buttons.add(const SizedBox(height: 10));
      buttons.add(_actionBtn(
        'Reject Quotation',
        Icons.cancel_outlined,
        AppTheme.error,
        () => _confirmStatusAction('REJECTED'),
      ));
    }

    // Provider: withdraw a PENDING quotation, or delete PENDING/WITHDRAWN
    if (_isProvider && q.isPending) {
      buttons.add(_actionBtn(
        'Withdraw Quotation',
        Icons.undo_outlined,
        const Color(0xFFF59E0B),
        () => _confirmStatusAction('WITHDRAWN'),
      ));
      buttons.add(const SizedBox(height: 10));
      buttons.add(_actionBtn(
        'Delete Quotation',
        Icons.delete_outline,
        AppTheme.error,
        _delete,
      ));
    }
    if (_isProvider && q.isWithdrawn) {
      buttons.add(_actionBtn(
        'Delete Quotation',
        Icons.delete_outline,
        AppTheme.error,
        _delete,
      ));
    }

    if (buttons.isEmpty) return const SizedBox.shrink();
    return Column(children: buttons);
  }

  Widget _actionBtn(
    String label,
    IconData icon,
    Color color,
    VoidCallback onTap,
  ) =>
      SizedBox(
        width: double.infinity,
        height: 50,
        child: ElevatedButton.icon(
          onPressed: onTap,
          icon: Icon(icon, size: 18),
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
          border: Border.all(color: AppTheme.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title,
                style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: AppTheme.textSecondary)),
            const SizedBox(height: 10),
            ...rows,
          ],
        ),
      );

  Widget _info(String k, String v) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
                width: 110,
                child: Text(k,
                    style: const TextStyle(
                        fontSize: 13, color: AppTheme.textSecondary))),
            Expanded(
                child: Text(v,
                    style: const TextStyle(
                        fontSize: 13, color: AppTheme.textPrimary))),
          ],
        ),
      );

  String _fmtDate(DateTime dt) => '${dt.day.toString().padLeft(2, '0')}/'
      '${dt.month.toString().padLeft(2, '0')}/'
      '${dt.year}  '
      '${dt.hour.toString().padLeft(2, '0')}:'
      '${dt.minute.toString().padLeft(2, '0')}';
}
