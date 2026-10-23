import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../services/invoice_service.dart';
import 'invoice_detail_screen.dart';

/// Logistics Provider creates an invoice for a DELIVERED trip.
class InvoiceCreateScreen extends StatefulWidget {
  final String tripId;
  final String? cropName;
  final double? estimatedCost;

  const InvoiceCreateScreen({
    super.key,
    required this.tripId,
    this.cropName,
    this.estimatedCost,
  });

  @override
  State<InvoiceCreateScreen> createState() => _InvoiceCreateScreenState();
}

class _InvoiceCreateScreenState extends State<InvoiceCreateScreen> {
  final _formKey = GlobalKey<FormState>();
  final _notesCtrl = TextEditingController();
  final _taxCtrl = TextEditingController(text: '0');
  final _dueDateCtrl = TextEditingController();

  // Line items
  final List<_LineItemController> _items = [];
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    // Pre-populate one line item using estimated cost if available
    _items.add(_LineItemController(
      description: widget.cropName != null
          ? 'Transportation — ${widget.cropName}'
          : 'Transportation charge',
      unitPrice: widget.estimatedCost?.toStringAsFixed(2) ?? '',
    ));
  }

  @override
  void dispose() {
    _notesCtrl.dispose();
    _taxCtrl.dispose();
    _dueDateCtrl.dispose();
    for (final i in _items) {
      i.dispose();
    }
    super.dispose();
  }

  void _addLineItem() {
    setState(() => _items.add(_LineItemController()));
  }

  void _removeItem(int idx) {
    if (_items.length == 1) return; // keep at least one
    setState(() => _items.removeAt(idx));
  }

  Future<void> _pickDueDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.now().add(const Duration(days: 15)),
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 365)),
    );
    if (picked != null) {
      _dueDateCtrl.text = picked.toIso8601String().split('T').first;
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _submitting = true;
      _error = null;
    });

    final lineItems = _items.map((c) => c.toMap()).toList();
    final taxRate = double.tryParse(_taxCtrl.text.trim()) ?? 0;

    final res = await InvoiceService.createInvoice(
      tripId: widget.tripId,
      lineItems: lineItems,
      taxRate: taxRate > 0 ? taxRate : null,
      dueDate:
          _dueDateCtrl.text.trim().isNotEmpty ? _dueDateCtrl.text.trim() : null,
      notes: _notesCtrl.text.trim().isNotEmpty ? _notesCtrl.text.trim() : null,
    );

    if (!mounted) return;
    setState(() => _submitting = false);

    if (res['ok'] == true) {
      final invoice = InvoiceService.parseSingle(res);
      if (invoice != null && mounted) {
        // Replace this screen with the invoice detail
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(
            builder: (_) => InvoiceDetailScreen(invoiceId: invoice.id),
          ),
        );
      }
    } else {
      setState(() =>
          _error = res['message']?.toString() ?? 'Failed to create invoice.');
    }
  }

  // ── Build ───────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: const Text('Create Invoice'),
        backgroundColor: AppTheme.surface,
        elevation: 0,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: AppTheme.border),
        ),
      ),
      body: Form(
        key: _formKey,
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // ── Line items ────────────────────────────────────────────
              _sectionTitle('Line Items'),
              const SizedBox(height: 8),
              ..._items
                  .asMap()
                  .entries
                  .map((e) => _buildLineItemCard(e.key, e.value)),
              const SizedBox(height: 8),
              TextButton.icon(
                onPressed: _addLineItem,
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Add Line Item'),
                style: TextButton.styleFrom(foregroundColor: AppTheme.primary),
              ),
              const SizedBox(height: 20),

              // ── Tax ───────────────────────────────────────────────────
              _sectionTitle('Tax Rate (%)'),
              const SizedBox(height: 8),
              _card([
                TextFormField(
                  controller: _taxCtrl,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                    labelText: 'Tax %',
                    suffixText: '%',
                    hintText: '0 for no tax',
                  ),
                  validator: (v) {
                    final n = double.tryParse(v ?? '');
                    if (n == null) return 'Enter a valid number';
                    if (n < 0 || n > 100) return 'Tax must be 0–100';
                    return null;
                  },
                ),
              ]),
              const SizedBox(height: 20),

              // ── Due date ──────────────────────────────────────────────
              _sectionTitle('Due Date (optional)'),
              const SizedBox(height: 8),
              _card([
                TextFormField(
                  controller: _dueDateCtrl,
                  readOnly: true,
                  onTap: _pickDueDate,
                  decoration: const InputDecoration(
                    labelText: 'Due Date',
                    prefixIcon: Icon(Icons.calendar_today_outlined),
                    hintText: 'Tap to select',
                  ),
                ),
              ]),
              const SizedBox(height: 20),

              // ── Notes ─────────────────────────────────────────────────
              _sectionTitle('Notes (optional)'),
              const SizedBox(height: 8),
              _card([
                TextFormField(
                  controller: _notesCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Notes',
                    hintText: 'Payment instructions, terms, etc.',
                  ),
                ),
              ]),
              const SizedBox(height: 20),

              // ── Error ─────────────────────────────────────────────────
              if (_error != null)
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppTheme.error.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                        color: AppTheme.error.withValues(alpha: 0.3)),
                  ),
                  child: Row(children: [
                    const Icon(Icons.error_outline,
                        color: AppTheme.error, size: 16),
                    const SizedBox(width: 8),
                    Expanded(
                        child: Text(_error!,
                            style: const TextStyle(
                                color: AppTheme.error, fontSize: 13))),
                  ]),
                ),
              if (_error != null) const SizedBox(height: 14),

              // ── Submit ────────────────────────────────────────────────
              SizedBox(
                width: double.infinity,
                height: 52,
                child: ElevatedButton(
                  onPressed: _submitting ? null : _submit,
                  child: _submitting
                      ? const SizedBox(
                          height: 22,
                          width: 22,
                          child: CircularProgressIndicator(
                              color: Colors.white, strokeWidth: 2))
                      : const Text('Create Invoice'),
                ),
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildLineItemCard(int idx, _LineItemController c) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text('Item ${idx + 1}',
              style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textSecondary)),
          if (_items.length > 1)
            GestureDetector(
              onTap: () => _removeItem(idx),
              child: const Icon(Icons.close, size: 18, color: AppTheme.error),
            ),
        ]),
        const SizedBox(height: 10),
        TextFormField(
          controller: c.descCtrl,
          decoration: const InputDecoration(labelText: 'Description *'),
          validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
        ),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
            child: TextFormField(
              controller: c.qtyCtrl,
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Qty *'),
              validator: (v) {
                final n = double.tryParse(v ?? '');
                if (n == null || n <= 0) return 'Enter valid qty';
                return null;
              },
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: TextFormField(
              controller: c.priceCtrl,
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Unit Price ₹ *'),
              validator: (v) {
                final n = double.tryParse(v ?? '');
                if (n == null || n < 0) return 'Enter valid price';
                return null;
              },
            ),
          ),
        ]),
      ]),
    );
  }

  Widget _sectionTitle(String t) => Text(t,
      style: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w600,
          color: AppTheme.textPrimary));

  Widget _card(List<Widget> children) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.border),
        ),
        child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
      );
}

class _LineItemController {
  final TextEditingController descCtrl;
  final TextEditingController qtyCtrl;
  final TextEditingController priceCtrl;

  _LineItemController({String description = '', String unitPrice = ''})
      : descCtrl = TextEditingController(text: description),
        qtyCtrl = TextEditingController(text: '1'),
        priceCtrl = TextEditingController(text: unitPrice);

  void dispose() {
    descCtrl.dispose();
    qtyCtrl.dispose();
    priceCtrl.dispose();
  }

  Map<String, dynamic> toMap() => {
        'description': descCtrl.text.trim(),
        'quantity': double.tryParse(qtyCtrl.text.trim()) ?? 1,
        'unitPrice': double.tryParse(priceCtrl.text.trim()) ?? 0,
      };
}
