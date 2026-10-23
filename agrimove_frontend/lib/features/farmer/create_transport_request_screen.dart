import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/crop.dart';
import '../../services/crop_service.dart';
import '../../services/transport_request_service.dart';

class CreateTransportRequestScreen extends StatefulWidget {
  final Crop? initialCrop;

  const CreateTransportRequestScreen({super.key, this.initialCrop});

  @override
  State<CreateTransportRequestScreen> createState() =>
      _CreateTransportRequestScreenState();
}

class _CreateTransportRequestScreenState
    extends State<CreateTransportRequestScreen> {
  // ── Form ──────────────────────────────────────────────────────────────────
  final _formKey = GlobalKey<FormState>();
  final _qtyCtrl = TextEditingController();
  final _pickupCtrl = TextEditingController();
  final _destCtrl = TextEditingController();
  final _budgetCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  final _reqsCtrl = TextEditingController();

  // ── State ─────────────────────────────────────────────────────────────────
  List<Crop> _crops = [];
  Crop? _selectedCrop;
  bool _loadingCrops = true;
  String? _cropError; // non-null → crop load failed
  bool _submitting = false;
  String? _submitError;

  String _unit = 'TONNE';
  String? _vehicleType;
  DateTime? _pickupTime;
  DateTime? _deadline;

  static const _units = ['TONNE', 'KG', 'QUINTAL'];
  static const _vehicleTypes = [
    'TRUCK',
    'MINI_TRUCK',
    'PICKUP_VAN',
    'TEMPO',
    'CONTAINER_TRUCK',
    'REFRIGERATED_TRUCK',
  ];

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  @override
  void initState() {
    super.initState();
    if (widget.initialCrop != null) {
      _selectedCrop = widget.initialCrop;
    }
    _loadCrops();
  }

  @override
  void dispose() {
    for (final c in [
      _qtyCtrl,
      _pickupCtrl,
      _destCtrl,
      _budgetCtrl,
      _notesCtrl,
      _reqsCtrl,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  // ── Crop loading ───────────────────────────────────────────────────────────

  Future<void> _loadCrops() async {
    setState(() {
      _loadingCrops = true;
      _cropError = null;
    });
    final result = await CropService.getCrops();
    if (!mounted) return;
    if (result.success) {
      setState(() {
        _crops = result.crops;
        _loadingCrops = false;
        // Keep _selectedCrop if it's still in the new list; otherwise clear it
        if (_selectedCrop != null &&
            !_crops.any((c) => c.id == _selectedCrop!.id)) {
          _selectedCrop = null;
        }
      });
    } else {
      setState(() {
        _cropError = result.errorMessage;
        _loadingCrops = false;
      });
    }
  }

  // ── Date/time picker ───────────────────────────────────────────────────────

  Future<void> _pickDateTime(bool isPickup) async {
    final now = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: now.add(const Duration(hours: 2)),
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.now(),
    );
    if (time == null || !mounted) return;
    final dt = DateTime(
      date.year,
      date.month,
      date.day,
      time.hour,
      time.minute,
    );
    setState(() {
      if (isPickup) {
        _pickupTime = dt;
      } else {
        _deadline = dt;
      }
    });
  }

  // ── Submit ─────────────────────────────────────────────────────────────────

  Future<void> _submit() async {
    setState(() => _submitError = null);

    if (!_formKey.currentState!.validate()) return;
    if (_selectedCrop == null) {
      setState(() => _submitError = 'Please select a crop.');
      return;
    }
    if (_pickupTime == null) {
      setState(() => _submitError = 'Please select a pickup date and time.');
      return;
    }
    if (_deadline == null) {
      setState(() => _submitError = 'Please select a delivery deadline.');
      return;
    }
    if (!_deadline!.isAfter(_pickupTime!)) {
      setState(
          () => _submitError = 'Delivery deadline must be after pickup time.');
      return;
    }

    setState(() => _submitting = true);

    final body = <String, dynamic>{
      'cropId': _selectedCrop!.id,
      'quantityTonnes': double.parse(_qtyCtrl.text.trim()),
      'unit': _unit,
      'pickupLocation': {'address': _pickupCtrl.text.trim()},
      'destination': {'address': _destCtrl.text.trim()},
      'requestedPickupTime': _pickupTime!.toIso8601String(),
      'deliveryDeadline': _deadline!.toIso8601String(),
      if (_vehicleType != null) 'preferredVehicleType': _vehicleType,
      if (_budgetCtrl.text.trim().isNotEmpty)
        'budgetMax': double.tryParse(_budgetCtrl.text.trim()),
      if (_notesCtrl.text.trim().isNotEmpty) 'notes': _notesCtrl.text.trim(),
      if (_reqsCtrl.text.trim().isNotEmpty)
        'specialRequirements': _reqsCtrl.text.trim(),
    };

    final res = await TransportRequestService.createRequest(body);
    if (!mounted) return;
    setState(() => _submitting = false);

    if (res['ok'] == true) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Transport request created!'),
          backgroundColor: AppTheme.primary,
          behavior: SnackBarBehavior.floating,
        ),
      );
      Navigator.of(context).pop(true); // signal parent to refresh
    } else {
      setState(() => _submitError =
          (res['message'] as String?) ?? 'Failed to create request.');
    }
  }

  // ── Build ──────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: const Text('Create Transport Request'),
        backgroundColor: AppTheme.surface,
        elevation: 0,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: AppTheme.border),
        ),
      ),
      body: _buildBody(),
    );
  }

  Widget _buildBody() {
    // Show spinner only on the initial load
    if (_loadingCrops && _crops.isEmpty) {
      return const Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircularProgressIndicator(color: AppTheme.primary),
            SizedBox(height: 14),
            Text('Loading crops…',
                style: TextStyle(fontSize: 13, color: AppTheme.textSecondary)),
          ],
        ),
      );
    }
    return Form(
      key: _formKey,
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // ── Crop & Cargo ──────────────────────────────────────────────
            _sectionHeader('Crop & Cargo'),
            _buildCropSelector(),
            const SizedBox(height: 14),
            _buildQuantityRow(),

            // ── Locations ─────────────────────────────────────────────────
            const SizedBox(height: 22),
            _sectionHeader('Locations'),
            TextFormField(
              controller: _pickupCtrl,
              decoration: const InputDecoration(
                labelText: 'Pickup Address *',
                prefixIcon: Icon(Icons.location_on_outlined),
              ),
              validator: (v) =>
                  v == null || v.trim().isEmpty ? 'Required' : null,
            ),
            const SizedBox(height: 14),
            TextFormField(
              controller: _destCtrl,
              decoration: const InputDecoration(
                labelText: 'Delivery Address *',
                prefixIcon: Icon(Icons.flag_outlined),
              ),
              validator: (v) =>
                  v == null || v.trim().isEmpty ? 'Required' : null,
            ),

            // ── Schedule ──────────────────────────────────────────────────
            const SizedBox(height: 22),
            _sectionHeader('Schedule'),
            _DateTimeTile(
              label: 'Pickup Date & Time *',
              value: _pickupTime,
              onTap: () => _pickDateTime(true),
            ),
            const SizedBox(height: 14),
            _DateTimeTile(
              label: 'Delivery Deadline *',
              value: _deadline,
              onTap: () => _pickDateTime(false),
            ),

            // ── Preferences ───────────────────────────────────────────────
            const SizedBox(height: 22),
            _sectionHeader('Preferences (optional)'),
            DropdownButtonFormField<String>(
              initialValue: _vehicleType,
              isExpanded: true,
              decoration:
                  const InputDecoration(labelText: 'Preferred Vehicle Type'),
              items: [
                const DropdownMenuItem<String>(
                    value: null, child: Text('Any vehicle type')),
                ..._vehicleTypes.map((t) => DropdownMenuItem(
                      value: t,
                      child: Text(t.replaceAll('_', ' ')),
                    )),
              ],
              onChanged: (v) => setState(() => _vehicleType = v),
            ),
            const SizedBox(height: 14),
            TextFormField(
              controller: _budgetCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Max Budget (₹)',
                prefixIcon: Icon(Icons.currency_rupee),
              ),
              validator: (v) {
                if (v == null || v.trim().isEmpty) return null; // optional
                if (double.tryParse(v.trim()) == null) {
                  return 'Enter a valid amount';
                }
                return null;
              },
            ),
            const SizedBox(height: 14),
            TextFormField(
              controller: _reqsCtrl,
              maxLines: 2,
              decoration:
                  const InputDecoration(labelText: 'Special Requirements'),
            ),
            const SizedBox(height: 14),
            TextFormField(
              controller: _notesCtrl,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Notes'),
            ),

            // ── Error banner ──────────────────────────────────────────────
            if (_submitError != null) ...[
              const SizedBox(height: 14),
              _ErrorBanner(_submitError!),
            ],

            // ── Submit ────────────────────────────────────────────────────
            const SizedBox(height: 24),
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
                            color: Colors.white, strokeWidth: 2),
                      )
                    : const Text('Create Request'),
              ),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  // ── Crop selector ──────────────────────────────────────────────────────────

  Widget _buildCropSelector() {
    // Error state — show inline banner + retry
    if (_cropError != null) {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppTheme.error.withValues(alpha: 0.07),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: AppTheme.error.withValues(alpha: 0.3)),
        ),
        child: Row(
          children: [
            const Icon(Icons.error_outline, color: AppTheme.error, size: 18),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                'Could not load crops: $_cropError',
                style: const TextStyle(fontSize: 13, color: AppTheme.error),
              ),
            ),
            TextButton(
              onPressed: _loadCrops,
              child: const Text('Retry',
                  style: TextStyle(color: AppTheme.primary)),
            ),
          ],
        ),
      );
    }

    // Empty state (loaded successfully but no crops in DB)
    if (_crops.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: const Color(0xFFFFFBEB),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: const Color(0xFFFDE68A)),
        ),
        child: Row(
          children: [
            const Icon(Icons.warning_amber_rounded,
                color: Color(0xFFF59E0B), size: 18),
            const SizedBox(width: 10),
            const Expanded(
              child: Text(
                'No crops available. Please ask an administrator to add crops.',
                style: TextStyle(fontSize: 13, color: Color(0xFF92400E)),
              ),
            ),
            TextButton(
              onPressed: _loadCrops,
              child: const Text('Refresh',
                  style: TextStyle(color: AppTheme.primary)),
            ),
          ],
        ),
      );
    }

    // Normal dropdown — categorised and sorted
    return DropdownButtonFormField<Crop>(
      initialValue: _selectedCrop,
      isExpanded: true,
      decoration: InputDecoration(
        labelText: 'Select Crop *',
        prefixIcon: _selectedCrop != null
            ? Padding(
                padding: const EdgeInsets.all(12),
                child: Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(
                    color:
                        _perishabilityColor(_selectedCrop!.perishabilityLevel),
                    shape: BoxShape.circle,
                  ),
                ),
              )
            : const Icon(Icons.grass_outlined),
      ),
      hint: const Text('Choose a crop…'),
      items: _buildCropItems(),
      onChanged: (v) => setState(() => _selectedCrop = v),
      validator: (_) => _selectedCrop == null ? 'Please select a crop' : null,
    );
  }

  List<DropdownMenuItem<Crop>> _buildCropItems() {
    // Group by category, then sort alphabetically within each group
    final grouped = <String, List<Crop>>{};
    for (final crop in _crops) {
      (grouped[crop.category] ??= []).add(crop);
    }
    for (final list in grouped.values) {
      list.sort((a, b) => a.name.compareTo(b.name));
    }
    final sortedCategories = grouped.keys.toList()..sort();

    final items = <DropdownMenuItem<Crop>>[];
    for (final cat in sortedCategories) {
      // Category header (disabled divider)
      items.add(DropdownMenuItem<Crop>(
        enabled: false,
        value: null,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Text(
            cat,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: AppTheme.textSecondary,
              letterSpacing: 0.8,
            ),
          ),
        ),
      ));
      for (final crop in grouped[cat]!) {
        items.add(DropdownMenuItem<Crop>(
          value: crop,
          child: Row(
            children: [
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  color: _perishabilityColor(crop.perishabilityLevel),
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  crop.name,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 14),
                ),
              ),
              const SizedBox(width: 6),
              Text(
                crop.perishabilityLevel,
                style: const TextStyle(
                    fontSize: 10, color: AppTheme.textSecondary),
              ),
              if (crop.requiresRefrigeration) ...[
                const SizedBox(width: 4),
                const Icon(Icons.ac_unit, size: 12, color: Color(0xFF2563EB)),
              ],
            ],
          ),
        ));
      }
    }
    return items;
  }

  // ── Quantity row ────────────────────────────────────────────────────────────

  Widget _buildQuantityRow() {
    return Row(
      children: [
        Expanded(
          flex: 3,
          child: TextFormField(
            controller: _qtyCtrl,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(
              labelText: 'Quantity *',
              prefixIcon: Icon(Icons.scale_outlined),
            ),
            validator: (v) {
              if (v == null || v.trim().isEmpty) return 'Required';
              final n = double.tryParse(v.trim());
              if (n == null || n <= 0) return 'Enter a valid quantity';
              return null;
            },
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          flex: 2,
          child: DropdownButtonFormField<String>(
            initialValue: _unit,
            decoration: const InputDecoration(labelText: 'Unit'),
            items: _units
                .map((u) => DropdownMenuItem(
                      value: u,
                      child: Text(u),
                    ))
                .toList(),
            onChanged: (v) => setState(() => _unit = v!),
          ),
        ),
      ],
    );
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  Widget _sectionHeader(String title) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Text(
          title,
          style: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: AppTheme.textSecondary,
          ),
        ),
      );

  Color _perishabilityColor(String level) => switch (level.toUpperCase()) {
        'LOW' => const Color(0xFF16A34A),
        'MEDIUM' => const Color(0xFFF59E0B),
        'HIGH' => const Color(0xFFEA580C),
        'CRITICAL' => const Color(0xFFDC2626),
        _ => AppTheme.textSecondary,
      };
}

// ── Date/time tile widget ──────────────────────────────────────────────────────

class _DateTimeTile extends StatelessWidget {
  final String label;
  final DateTime? value;
  final VoidCallback onTap;

  const _DateTimeTile({
    required this.label,
    required this.value,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final hasValue = value != null;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: hasValue ? AppTheme.primary : AppTheme.border,
            width: hasValue ? 1.5 : 1,
          ),
        ),
        child: Row(
          children: [
            Icon(
              Icons.calendar_today_outlined,
              size: 18,
              color: hasValue ? AppTheme.primary : AppTheme.textSecondary,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                hasValue
                    ? '${value!.day.toString().padLeft(2, '0')}/'
                        '${value!.month.toString().padLeft(2, '0')}/'
                        '${value!.year}  '
                        '${value!.hour.toString().padLeft(2, '0')}:'
                        '${value!.minute.toString().padLeft(2, '0')}'
                    : label,
                style: TextStyle(
                  fontSize: 14,
                  color: hasValue ? AppTheme.textPrimary : AppTheme.textHint,
                  fontWeight: hasValue ? FontWeight.w500 : FontWeight.normal,
                ),
              ),
            ),
            Icon(
              hasValue ? Icons.check_circle_outline : Icons.arrow_drop_down,
              color: hasValue ? AppTheme.primary : AppTheme.textSecondary,
              size: 20,
            ),
          ],
        ),
      ),
    );
  }
}

// ── Error banner widget ────────────────────────────────────────────────────────

class _ErrorBanner extends StatelessWidget {
  final String message;
  const _ErrorBanner(this.message);

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppTheme.error.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppTheme.error.withValues(alpha: 0.3)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.error_outline, color: AppTheme.error, size: 16),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(color: AppTheme.error, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}
