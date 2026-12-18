import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';

class DeliveryConfirmationModal extends StatefulWidget {
  final Map<String, dynamic> delivery;
  final VoidCallback onConfirmed;

  const DeliveryConfirmationModal({
    super.key,
    required this.delivery,
    required this.onConfirmed,
  });

  @override
  State<DeliveryConfirmationModal> createState() => _DeliveryConfirmationModalState();
}

class _DeliveryConfirmationModalState extends State<DeliveryConfirmationModal> {
  late TextEditingController _quantityController;
  late TextEditingController _notesController;
  final _formKey = GlobalKey<FormState>();
  String _selectedRating = 'EXCELLENT';
  bool _isSubmitting = false;

  final List<String> _ratings = ['EXCELLENT', 'GOOD', 'ACCEPTABLE', 'DAMAGED'];

  @override
  void initState() {
    super.initState();
    final weight = (widget.delivery['totalWeightKg'] as num?)?.toDouble() ??
        (widget.delivery['expectedQuantityKg'] as num?)?.toDouble() ??
        5000.0;
    _quantityController = TextEditingController(text: weight.toStringAsFixed(0));
    _notesController = TextEditingController();
  }

  @override
  void dispose() {
    _quantityController.dispose();
    _notesController.dispose();
    super.dispose();
  }

  Future<void> _submitConfirmation() async {
    if (!_formKey.currentState!.validate()) return;

    final quantity = double.tryParse(_quantityController.text.trim());
    if (quantity == null || quantity <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please enter a valid positive received quantity (kg)'),
          backgroundColor: AppColors.errorRed,
        ),
      );
      return;
    }

    final auth = Provider.of<AuthService>(context, listen: false);
    if (auth.token == null) return;

    setState(() => _isSubmitting = true);
    try {
      final tripId = widget.delivery['tripId'] ?? widget.delivery['id'];
      await ApiService.confirmDelivery(
        auth.token!,
        tripId,
        receivedQuantity: quantity,
        conditionRating: _selectedRating,
        issueNotes: _notesController.text.trim(),
      );

      if (mounted) {
        Navigator.pop(context);
        widget.onConfirmed();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Delivery receipt confirmed successfully! Produce marked as SOLD & Delivered.'),
            backgroundColor: AppColors.successGreen,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error confirming delivery: $e'),
            backgroundColor: AppColors.errorRed,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  Color _getRatingColor(String rating) {
    switch (rating) {
      case 'EXCELLENT':
        return AppColors.successGreen;
      case 'GOOD':
        return AppColors.infoBlue;
      case 'ACCEPTABLE':
        return AppColors.warningAmber;
      case 'DAMAGED':
        return AppColors.errorRed;
      default:
        return AppColors.textMuted;
    }
  }

  @override
  Widget build(BuildContext context) {
    final cropName = widget.delivery['cropName'] ?? 'Farm Produce';
    final driverName = widget.delivery['driverName'] ?? 'Driver';
    final plate = widget.delivery['vehiclePlate'] ?? 'N/A';
    final expectedWeight = (widget.delivery['totalWeightKg'] as num?)?.toDouble() ??
        (widget.delivery['expectedQuantityKg'] as num?)?.toDouble() ??
        5000.0;
    final origin = widget.delivery['origin'] ?? 'Origin Farm';
    final destination = widget.delivery['destination'] ?? 'Destination Hub';

    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppDimensions.radiusLg)),
      backgroundColor: AppColors.surfaceWhite,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 520),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppDimensions.spacingLg),
          child: Form(
            key: _formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Header
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Expanded(
                      child: Row(
                        children: [
                          Icon(Icons.verified_rounded, color: AppColors.primaryGreen, size: 24),
                          SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Confirm Consignment Receipt',
                              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: AppColors.textDark),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close_rounded, size: 20),
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
                const Divider(height: 20),

                // Consignment Summary
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.accentSage,
                    borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
                    border: Border.all(color: AppColors.primaryGreen.withValues(alpha: 0.2)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Text(
                              'Produce: $cropName',
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: AppColors.textDark),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            'Expected: ${expectedWeight.toStringAsFixed(0)} kg',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12, color: AppColors.primaryGreen),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text('Driver: $driverName • Vehicle: $plate', style: const TextStyle(fontSize: 12, color: AppColors.textBody)),
                      Text('Route: $origin ➔ $destination', style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                    ],
                  ),
                ),
                const SizedBox(height: 16),

                // Actual received quantity
                TextFormField(
                  controller: _quantityController,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                    labelText: 'Actual Net Weight Received (kg) *',
                    hintText: 'e.g. 5000',
                    prefixIcon: Icon(Icons.scale_rounded, color: AppColors.primaryGreen),
                  ),
                  validator: (v) {
                    if (v == null || v.trim().isEmpty) return 'Enter received weight';
                    final val = double.tryParse(v.trim());
                    if (val == null || val <= 0) return 'Must be a positive number';
                    return null;
                  },
                ),
                const SizedBox(height: 16),

                // Cargo condition rating
                const Text('Cargo Quality & Condition Rating *', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: AppColors.textDark)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _ratings.map((rating) {
                    final isSelected = _selectedRating == rating;
                    final color = _getRatingColor(rating);
                    return ChoiceChip(
                      label: Text(rating),
                      selected: isSelected,
                      selectedColor: color.withValues(alpha: 0.18),
                      backgroundColor: AppColors.backgroundLight,
                      labelStyle: TextStyle(
                        color: isSelected ? color : AppColors.textBody,
                        fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                        fontSize: 12,
                      ),
                      side: BorderSide(color: isSelected ? color : AppColors.borderLight),
                      onSelected: (selected) {
                        if (selected) setState(() => _selectedRating = rating);
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 16),

                // Notes
                TextFormField(
                  controller: _notesController,
                  decoration: const InputDecoration(
                    labelText: 'Delivery Notes / Inspection Remarks',
                    hintText: 'e.g. Seal intact, verified moisture content and crate count',
                    prefixIcon: Icon(Icons.notes_rounded, color: AppColors.textMuted),
                  ),
                  maxLines: 2,
                ),
                const SizedBox(height: 24),

                // Actions
                Wrap(
                  alignment: WrapAlignment.end,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 10,
                  runSpacing: 10,
                  children: [
                    TextButton(
                      onPressed: () => Navigator.pop(context),
                      child: const Text('Cancel'),
                    ),
                    ElevatedButton.icon(
                      onPressed: _isSubmitting ? null : _submitConfirmation,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.primaryGreen,
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      ),
                      icon: _isSubmitting
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                            )
                          : const Icon(Icons.check_circle_outline_rounded, size: 18),
                      label: Text(_isSubmitting ? 'Confirming...' : 'Confirm Delivery Receipt'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
