import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/transport_request.dart';
import '../../services/quotation_service.dart';

/// Provider submits a new quotation for a transport request.
/// Pass [request] so the screen can display context (crop, route, etc.)
/// without an extra network call.
class QuotationCreateScreen extends StatefulWidget {
  final TransportRequest request;
  const QuotationCreateScreen({super.key, required this.request});

  @override
  State<QuotationCreateScreen> createState() => _State();
}

class _State extends State<QuotationCreateScreen> {
  final _formKey = GlobalKey<FormState>();

  final _priceCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();

  DateTime? _pickupDate;
  DateTime? _deliveryDate;
  bool _submitting = false;

  @override
  void dispose() {
    _priceCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickDate({required bool isPickup}) async {
    final initial = isPickup
        ? (_pickupDate ?? widget.request.requestedPickupTime)
        : (_deliveryDate ?? widget.request.deliveryDeadline);

    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime.now().subtract(const Duration(days: 1)),
      lastDate: DateTime.now().add(const Duration(days: 365)),
    );
    if (picked == null || !mounted) return;

    setState(() {
      if (isPickup) {
        _pickupDate = picked;
      } else {
        _deliveryDate = picked;
      }
    });
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    final price = double.tryParse(_priceCtrl.text.trim());
    if (price == null || price <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('Enter a valid proposed price.'),
        backgroundColor: AppTheme.error,
      ));
      return;
    }

    setState(() => _submitting = true);
    final res = await QuotationService.createQuotation(
      transportRequestId: widget.request.id,
      proposedPrice: price,
      estimatedPickupDate: _pickupDate?.toIso8601String(),
      estimatedDeliveryDate: _deliveryDate?.toIso8601String(),
      notes: _notesCtrl.text.trim(),
    );
    if (!mounted) return;
    setState(() => _submitting = false);

    if (res['ok'] == true) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('Quotation submitted successfully.'),
        backgroundColor: AppTheme.primary,
      ));
      Navigator.of(context).pop(true); // signal parent to refresh
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(res['message']?.toString() ?? 'Submission failed'),
        backgroundColor: AppTheme.error,
      ));
    }
  }

  @override
  Widget build(BuildContext context) {
    final req = widget.request;
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: const Text('Submit Quotation'),
        backgroundColor: AppTheme.surface,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Form(
          key: _formKey,
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            // ── Request summary (read-only) ─────────────────────────────────
            _summaryCard(req),
            const SizedBox(height: 20),

            // ── Proposed price ──────────────────────────────────────────────
            _sectionLabel('Proposed Price (₹) *'),
            TextFormField(
              controller: _priceCtrl,
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(
                hintText: 'e.g. 45000',
                prefixText: '₹ ',
              ),
              validator: (v) {
                if (v == null || v.trim().isEmpty) return 'Price is required';
                final n = double.tryParse(v.trim());
                if (n == null || n <= 0) return 'Enter a valid positive number';
                return null;
              },
            ),
            const SizedBox(height: 16),

            // ── Estimated pickup date ───────────────────────────────────────
            _sectionLabel('Estimated Pickup Date (optional)'),
            _datePicker(
              label:
                  _pickupDate != null ? _fmtDate(_pickupDate!) : 'Select date',
              onTap: () => _pickDate(isPickup: true),
              onClear: _pickupDate != null
                  ? () => setState(() => _pickupDate = null)
                  : null,
            ),
            const SizedBox(height: 16),

            // ── Estimated delivery date ─────────────────────────────────────
            _sectionLabel('Estimated Delivery Date (optional)'),
            _datePicker(
              label: _deliveryDate != null
                  ? _fmtDate(_deliveryDate!)
                  : 'Select date',
              onTap: () => _pickDate(isPickup: false),
              onClear: _deliveryDate != null
                  ? () => setState(() => _deliveryDate = null)
                  : null,
            ),
            const SizedBox(height: 16),

            // ── Notes ───────────────────────────────────────────────────────
            _sectionLabel('Notes (optional)'),
            TextFormField(
              controller: _notesCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                hintText: 'Additional information for the farmer…',
              ),
            ),
            const SizedBox(height: 28),

            // ── Submit ──────────────────────────────────────────────────────
            SizedBox(
              width: double.infinity,
              height: 50,
              child: ElevatedButton.icon(
                onPressed: _submitting ? null : _submit,
                icon: _submitting
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(
                            color: Colors.white, strokeWidth: 2))
                    : const Icon(Icons.send_outlined, size: 18),
                label: Text(_submitting ? 'Submitting…' : 'Submit Quotation'),
                style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF2563EB)),
              ),
            ),
            const SizedBox(height: 20),
          ]),
        ),
      ),
    );
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  Widget _summaryCard(TransportRequest req) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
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
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                req.cropName ?? 'Unknown Crop',
                style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: AppTheme.textPrimary),
              ),
              Text('${req.quantityTonnes} ${req.unit}',
                  style: const TextStyle(
                      fontSize: 12, color: AppTheme.textSecondary)),
            ]),
          ),
        ]),
        const SizedBox(height: 12),
        _infoRow(
            Icons.location_on_outlined, 'Pickup', req.pickupLocation.display),
        const SizedBox(height: 4),
        _infoRow(Icons.flag_outlined, 'Delivery', req.destination.display),
        if (req.budgetMax != null) ...[
          const SizedBox(height: 4),
          _infoRow(Icons.currency_rupee, 'Budget',
              '₹${req.budgetMax!.toStringAsFixed(0)}'),
        ],
      ]),
    );
  }

  Widget _infoRow(IconData icon, String label, String value) {
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Icon(icon, size: 13, color: AppTheme.textSecondary),
      const SizedBox(width: 6),
      Text('$label: ',
          style: const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
      Expanded(
        child: Text(value,
            style: const TextStyle(fontSize: 12, color: AppTheme.textPrimary),
            maxLines: 1,
            overflow: TextOverflow.ellipsis),
      ),
    ]);
  }

  Widget _sectionLabel(String text) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Text(text,
            style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppTheme.textSecondary)),
      );

  Widget _datePicker({
    required String label,
    required VoidCallback onTap,
    VoidCallback? onClear,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: AppTheme.border),
        ),
        child: Row(children: [
          const Icon(Icons.calendar_today_outlined,
              size: 16, color: AppTheme.textSecondary),
          const SizedBox(width: 10),
          Expanded(
            child: Text(label,
                style: TextStyle(
                    fontSize: 14,
                    color: onClear != null
                        ? AppTheme.textPrimary
                        : AppTheme.textHint)),
          ),
          if (onClear != null)
            GestureDetector(
              onTap: onClear,
              child: const Icon(Icons.close,
                  size: 16, color: AppTheme.textSecondary),
            ),
        ]),
      ),
    );
  }

  String _fmtDate(DateTime dt) => '${dt.day.toString().padLeft(2, '0')}/'
      '${dt.month.toString().padLeft(2, '0')}/'
      '${dt.year}';
}
