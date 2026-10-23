import 'package:flutter/material.dart';
import '../../core/auth_service.dart';
import '../../core/constants.dart';
import '../../core/theme.dart';
import '../../models/invoice.dart';
import '../../services/invoice_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';

/// Displays invoice details for any stakeholder.
/// Farmers can mark it PAID or DISPUTED.
/// Logistics Providers can mark it ISSUED or CANCELLED.
class InvoiceDetailScreen extends StatefulWidget {
  final String invoiceId;
  const InvoiceDetailScreen({super.key, required this.invoiceId});

  @override
  State<InvoiceDetailScreen> createState() => _InvoiceDetailScreenState();
}

class _InvoiceDetailScreenState extends State<InvoiceDetailScreen> {
  Invoice? _invoice;
  bool _loading = true;
  String? _error;
  bool _actioning = false;
  String? _role;
  bool _changed = false;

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
    _role = await AuthService.getRole();
    final res = await InvoiceService.getInvoiceById(widget.invoiceId);
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _invoice = InvoiceService.parseSingle(res);
        _loading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  // ── Status actions ──────────────────────────────────────────────────────────

  Future<void> _markPaid() async {
    final ok = await _confirm('Mark Invoice as PAID?',
        'This confirms you have paid ${_currency(_invoice!.totalAmount)} to the provider.');
    if (!ok) return;
    _doStatusChange('PAID');
  }

  Future<void> _dispute() async {
    final reason = await _reasonDialog('Raise Dispute');
    if (reason == null) return;
    setState(() => _actioning = true);
    final res = await InvoiceService.updateStatus(widget.invoiceId, 'DISPUTED',
        disputeReason: reason.isNotEmpty ? reason : null);
    if (!mounted) return;
    setState(() => _actioning = false);
    if (res['ok'] == true) {
      _changed = true;
      _snack('Invoice disputed.', AppTheme.error);
      _load();
    } else {
      _snack(res['message'] ?? 'Failed', AppTheme.error);
    }
  }

  Future<void> _markIssued() async {
    final ok = await _confirm(
        'Issue Invoice?', 'The invoice will be sent to the farmer/buyer.');
    if (!ok) return;
    _doStatusChange('ISSUED');
  }

  Future<void> _cancel() async {
    final ok = await _confirm('Cancel Invoice?', 'This will void the invoice.');
    if (!ok) return;
    _doStatusChange('CANCELLED');
  }

  Future<void> _doStatusChange(String status) async {
    setState(() => _actioning = true);
    final res = await InvoiceService.updateStatus(widget.invoiceId, status);
    if (!mounted) return;
    setState(() => _actioning = false);
    if (res['ok'] == true) {
      _changed = true;
      _snack('Invoice updated to $status.', AppTheme.primary);
      _load();
    } else {
      _snack(res['message'] ?? 'Failed', AppTheme.error);
    }
  }

  Future<void> _uploadPodDialog() async {
    final ctrl = TextEditingController();
    final url = await showDialog<String>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Upload Proof of Delivery'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(
            labelText: 'POD Document URL',
            hintText: 'https://...',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, ctrl.text.trim()),
            child: const Text('Submit'),
          ),
        ],
      ),
    );
    if (url == null || url.isEmpty) return;
    setState(() => _actioning = true);
    final res = await InvoiceService.uploadPod(widget.invoiceId, url);
    if (!mounted) return;
    setState(() => _actioning = false);
    if (res['ok'] == true) {
      _changed = true;
      _snack('Proof of delivery uploaded.', AppTheme.primary);
      _load();
    } else {
      _snack(res['message'] ?? 'Upload failed', AppTheme.error);
    }
  }

  // ── Build ───────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        Navigator.pop(context, _changed);
      },
      child: Scaffold(
        backgroundColor: AppTheme.background,
        appBar: AppBar(
          title: Text(_invoice != null ? _invoice!.invoiceNumber : 'Invoice'),
          backgroundColor: AppTheme.surface,
          elevation: 0,
          leading: BackButton(
            onPressed: () => Navigator.pop(context, _changed),
          ),
          actions: [
            IconButton(
                icon: const Icon(Icons.refresh),
                onPressed: _loading ? null : _load),
          ],
          bottom: const PreferredSize(
            preferredSize: Size.fromHeight(1),
            child: Divider(height: 1, color: AppTheme.border),
          ),
        ),
        body: _loading
            ? const Center(
                child: CircularProgressIndicator(color: AppTheme.primary))
            : _error != null
                ? ErrorState(message: _error!, onRetry: _load)
                : _invoice == null
                    ? const ErrorState(message: 'Invoice not found.')
                    : _buildBody(),
      ),
    );
  }

  Widget _buildBody() {
    final inv = _invoice!;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // ── Header card ──────────────────────────────────────────────────
          _card([
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              Text(inv.invoiceNumber,
                  style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.textPrimary)),
              StatusBadge(inv.status),
            ]),
            const SizedBox(height: 8),
            _row('Currency', inv.currency),
            if (inv.companyName != null) _row('Provider', inv.companyName!),
            if (inv.farmerName != null) _row('Client', inv.farmerName!),
            if (inv.dueDate != null) _row('Due Date', _fmtStr(inv.dueDate)),
            if (inv.issuedAt != null) _row('Issued', _fmtStr(inv.issuedAt)),
            if (inv.paidAt != null) _row('Paid', _fmtStr(inv.paidAt)),
          ]),
          const SizedBox(height: 14),

          // ── Line items ───────────────────────────────────────────────────
          _sectionTitle('Line Items'),
          const SizedBox(height: 8),
          _card([
            // Header row
            const Row(children: [
              Expanded(
                  flex: 5,
                  child: Text('Description',
                      style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: AppTheme.textSecondary))),
              Expanded(
                  flex: 2,
                  child: Text('Qty',
                      textAlign: TextAlign.right,
                      style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: AppTheme.textSecondary))),
              Expanded(
                  flex: 3,
                  child: Text('Unit Price',
                      textAlign: TextAlign.right,
                      style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: AppTheme.textSecondary))),
              Expanded(
                  flex: 3,
                  child: Text('Total',
                      textAlign: TextAlign.right,
                      style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: AppTheme.textSecondary))),
            ]),
            const Divider(color: AppTheme.border, height: 12),
            ...inv.lineItems.map((li) => Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Row(children: [
                    Expanded(
                        flex: 5,
                        child: Text(li.description,
                            style: const TextStyle(
                                fontSize: 12, color: AppTheme.textPrimary))),
                    Expanded(
                        flex: 2,
                        child: Text(li.quantity.toStringAsFixed(1),
                            textAlign: TextAlign.right,
                            style: const TextStyle(
                                fontSize: 12, color: AppTheme.textPrimary))),
                    Expanded(
                        flex: 3,
                        child: Text(_currency(li.unitPrice),
                            textAlign: TextAlign.right,
                            style: const TextStyle(
                                fontSize: 12, color: AppTheme.textPrimary))),
                    Expanded(
                        flex: 3,
                        child: Text(_currency(li.total),
                            textAlign: TextAlign.right,
                            style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: AppTheme.textPrimary))),
                  ]),
                )),
            const Divider(color: AppTheme.border, height: 12),
            _totalsRow('Subtotal', inv.subtotal),
            if (inv.taxRate > 0)
              _totalsRow(
                  'Tax (${inv.taxRate.toStringAsFixed(0)}%)', inv.taxAmount),
            _totalsRow('Total', inv.totalAmount, bold: true),
          ]),
          const SizedBox(height: 14),

          // ── Notes ────────────────────────────────────────────────────────
          if (inv.notes.isNotEmpty) ...[
            _sectionTitle('Notes'),
            const SizedBox(height: 8),
            _card([
              Text(inv.notes,
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textPrimary))
            ]),
            const SizedBox(height: 14),
          ],

          // ── Dispute reason ───────────────────────────────────────────────
          if (inv.disputeReason != null) ...[
            _sectionTitle('Dispute Reason'),
            const SizedBox(height: 8),
            _card([
              Text(inv.disputeReason!,
                  style: const TextStyle(fontSize: 13, color: AppTheme.error))
            ]),
            const SizedBox(height: 14),
          ],

          // ── Proof of Delivery ─────────────────────────────────────────────
          if (inv.podUrl != null) ...[
            _sectionTitle('Proof of Delivery'),
            const SizedBox(height: 8),
            _card([
              Row(children: [
                const Icon(Icons.receipt_long_outlined,
                    color: AppTheme.primary, size: 20),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(inv.podUrl!,
                      style: const TextStyle(
                          fontSize: 13,
                          color: AppTheme.primary,
                          decoration: TextDecoration.underline),
                      overflow: TextOverflow.ellipsis),
                ),
              ]),
            ]),
            const SizedBox(height: 14),
          ],

          // ── Actions ──────────────────────────────────────────────────────
          if (_actioning)
            const Center(
                child: CircularProgressIndicator(color: AppTheme.primary))
          else
            _buildActions(inv),
          const SizedBox(height: 24),
        ],
      ),
    );
  }

  Widget _buildActions(Invoice inv) {
    final isFarmer = _role == UserRole.farmer || _role == UserRole.buyer;
    final isProvider = _role == UserRole.logisticsProvider;

    final actions = <Widget>[];

    if (isFarmer && inv.isIssued) {
      actions.add(_actionButton('Mark as Paid', Icons.check_circle_outline,
          AppTheme.primary, _markPaid));
      actions.add(const SizedBox(height: 10));
      actions.add(_actionButton(
          'Raise Dispute', Icons.report_outlined, AppTheme.error, _dispute,
          outlined: true));
    }

    if (isProvider && inv.isDraft) {
      actions.add(_actionButton(
          'Issue Invoice', Icons.send_outlined, AppTheme.primary, _markIssued));
      actions.add(const SizedBox(height: 10));
      actions.add(_actionButton(
          'Cancel Invoice', Icons.cancel_outlined, AppTheme.error, _cancel,
          outlined: true));
    }

    if (isProvider && inv.isIssued) {
      actions.add(_actionButton(
          'Cancel Invoice', Icons.cancel_outlined, AppTheme.error, _cancel,
          outlined: true));
    }

    if (isProvider &&
        (inv.isDraft || inv.isIssued) &&
        (inv.podUrl == null || inv.podUrl!.isEmpty)) {
      actions.add(const SizedBox(height: 10));
      actions.add(_actionButton('Upload Proof of Delivery',
          Icons.upload_file_outlined, const Color(0xFF2563EB), _uploadPodDialog,
          outlined: true));
    }

    if (actions.isEmpty) return const SizedBox.shrink();
    return Column(children: actions);
  }

  Widget _actionButton(
      String label, IconData icon, Color color, VoidCallback onTap,
      {bool outlined = false}) {
    if (outlined) {
      return SizedBox(
        width: double.infinity,
        height: 48,
        child: OutlinedButton.icon(
          onPressed: onTap,
          icon: Icon(icon, size: 18),
          label: Text(label),
          style: OutlinedButton.styleFrom(
            foregroundColor: color,
            side: BorderSide(color: color),
            shape:
                RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          ),
        ),
      );
    }
    return SizedBox(
      width: double.infinity,
      height: 48,
      child: ElevatedButton.icon(
        onPressed: onTap,
        icon: Icon(icon, size: 18),
        label: Text(label),
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          foregroundColor: Colors.white,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ),
      ),
    );
  }

  // ── Shared helpers ──────────────────────────────────────────────────────────

  Widget _card(List<Widget> children) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.border),
        ),
        child: Column(
            crossAxisAlignment: CrossAxisAlignment.start, children: children),
      );

  Widget _sectionTitle(String t) => Text(t,
      style: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w600,
          color: AppTheme.textPrimary));

  Widget _row(String k, String v) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(children: [
          SizedBox(
              width: 90,
              child: Text(k,
                  style: const TextStyle(
                      fontSize: 12, color: AppTheme.textSecondary))),
          Expanded(
              child: Text(v,
                  style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                      color: AppTheme.textPrimary))),
        ]),
      );

  Widget _totalsRow(String label, double amount, {bool bold = false}) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 4),
        child:
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text(label,
              style: TextStyle(
                  fontSize: 13,
                  fontWeight: bold ? FontWeight.bold : FontWeight.normal,
                  color: AppTheme.textPrimary)),
          Text(_currency(amount),
              style: TextStyle(
                  fontSize: 13,
                  fontWeight: bold ? FontWeight.bold : FontWeight.normal,
                  color: AppTheme.textPrimary)),
        ]),
      );

  String _currency(double v) => '₹${v.toStringAsFixed(2)}';

  String _fmtStr(String? iso) {
    if (iso == null) return '';
    try {
      final d = DateTime.parse(iso).toLocal();
      return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
    } catch (_) {
      return iso;
    }
  }

  Future<bool> _confirm(String title, String msg) async =>
      await showDialog<bool>(
          context: context,
          builder: (_) => AlertDialog(
                title: Text(title),
                content: Text(msg),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(context, false),
                      child: const Text('Cancel')),
                  ElevatedButton(
                      onPressed: () => Navigator.pop(context, true),
                      child: const Text('Confirm')),
                ],
              )) ??
      false;

  Future<String?> _reasonDialog(String title) async {
    final ctrl = TextEditingController();
    return showDialog<String>(
        context: context,
        builder: (_) => AlertDialog(
              title: Text(title),
              content: TextField(
                  controller: ctrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                      hintText: 'Reason (optional)',
                      border: OutlineInputBorder())),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Cancel')),
                ElevatedButton(
                    onPressed: () => Navigator.pop(context, ctrl.text),
                    child: const Text('Submit')),
              ],
            ));
  }

  void _snack(String msg, Color color) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(msg),
        backgroundColor: color,
        behavior: SnackBarBehavior.floating));
  }
}
