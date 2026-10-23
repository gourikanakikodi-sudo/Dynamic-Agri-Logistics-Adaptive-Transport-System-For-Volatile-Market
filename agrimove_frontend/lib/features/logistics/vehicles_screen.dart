import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../models/vehicle.dart';
import '../../services/vehicle_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';

class VehiclesScreen extends StatefulWidget {
  const VehiclesScreen({super.key});

  @override
  State<VehiclesScreen> createState() => _VehiclesScreenState();
}

class _VehiclesScreenState extends State<VehiclesScreen> {
  List<Vehicle> _vehicles = [];
  bool _loading = true;
  String? _error;
  String? _filterStatus;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (!mounted) return;

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final res = await VehicleService.listVehicles(
        status: _filterStatus,
        limit: 100,
      );

      debugPrint('VEHICLES API RESPONSE: $res');

      if (!mounted) return;

      if (res['ok'] == true) {
        final vehicles = VehicleService.parseList(res);

        setState(() {
          _vehicles = vehicles;
          _loading = false;
        });

        debugPrint('VEHICLES PARSED COUNT: ${vehicles.length}');
      } else {
        setState(() {
          _error = res['message']?.toString() ??
              'Unable to load vehicles. Please try again.';
          _loading = false;
        });
      }
    } catch (e, stackTrace) {
      debugPrint('VEHICLES LOAD ERROR: $e');
      debugPrintStack(stackTrace: stackTrace);

      if (!mounted) return;

      setState(() {
        _error = 'Failed to load vehicles: $e';
        _loading = false;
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
          _buildFilter(),
          Expanded(child: _buildList()),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openAddVehicle,
        backgroundColor: AppTheme.primary,
        icon: const Icon(Icons.add),
        label: const Text('Add Vehicle'),
      ),
    );
  }

  Widget _buildHeader() {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
      color: AppTheme.surface,
      child: Row(
        children: [
          const Icon(
            Icons.directions_car_outlined,
            size: 20,
            color: AppTheme.primary,
          ),
          const SizedBox(width: 8),
          const Expanded(
            child: Text(
              'My Fleet',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPrimary,
              ),
            ),
          ),
          IconButton(
            tooltip: 'Refresh vehicles',
            onPressed: _loading ? null : _load,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
    );
  }

  Widget _buildFilter() {
    final options = <String?>[null, ...VehicleStatus.all];

    return SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 6,
        ),
        itemCount: options.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (_, i) {
          final status = options[i];
          final selected = _filterStatus == status;

          return GestureDetector(
            onTap: () {
              if (_filterStatus == status) return;

              setState(() => _filterStatus = status);
              _load();
            },
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              decoration: BoxDecoration(
                color: selected ? AppTheme.primary : AppTheme.surface,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(
                  color: selected ? AppTheme.primary : AppTheme.border,
                ),
              ),
              child: Center(
                child: Text(
                  status == null ? 'All' : status.replaceAll('_', ' '),
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                    color: selected ? Colors.white : AppTheme.textPrimary,
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildList() {
    if (_loading) {
      return const Center(
        child: CircularProgressIndicator(
          color: AppTheme.primary,
        ),
      );
    }

    if (_error != null) {
      return ErrorState(
        message: _error!,
        onRetry: _load,
      );
    }

    if (_vehicles.isEmpty) {
      return EmptyState(
        icon: Icons.directions_car_outlined,
        title: 'No vehicles found',
        subtitle: _filterStatus == null
            ? 'Add a vehicle to start managing your fleet.'
            : 'No vehicles match this status. Try another filter.',
        actionLabel: 'Add Vehicle',
        onAction: _openAddVehicle,
      );
    }

    return RefreshIndicator(
      onRefresh: _load,
      color: AppTheme.primary,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _vehicles.length,
        itemBuilder: (_, i) {
          final vehicle = _vehicles[i];

          return Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _VehicleCard(
              vehicle: vehicle,
              onTap: () => _openDetails(vehicle),
              onStatus: () => _openStatusUpdate(vehicle),
            ),
          );
        },
      ),
    );
  }

  Future<void> _openAddVehicle() async {
    final added = await Navigator.push<bool>(
      context,
      MaterialPageRoute(
        builder: (_) => const AddVehicleScreen(),
      ),
    );

    if (added == true && mounted) {
      await _load();
    }
  }

  Future<void> _openDetails(Vehicle vehicle) async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => VehicleDetailsScreen(
          vehicleId: vehicle.id,
        ),
      ),
    );

    if (mounted) await _load();
  }

  Future<void> _openStatusUpdate(Vehicle vehicle) async {
    final updated = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _StatusUpdateSheet(vehicle: vehicle),
    );

    if (updated == true && mounted) {
      await _load();
    }
  }
}

class _VehicleCard extends StatelessWidget {
  final Vehicle vehicle;
  final VoidCallback onTap;
  final VoidCallback onStatus;

  const _VehicleCard({
    required this.vehicle,
    required this.onTap,
    required this.onStatus,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: AppTheme.border),
      ),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: const Color(0xFFEFF6FF),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(
                      Icons.directions_car,
                      size: 20,
                      color: Color(0xFF2563EB),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          vehicle.displayName,
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: AppTheme.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          vehicle.registrationNumber,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  StatusBadge(vehicle.status),
                ],
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 12,
                runSpacing: 8,
                children: [
                  _Chip(
                    Icons.category_outlined,
                    VehicleType.label(vehicle.vehicleType),
                  ),
                  _Chip(
                    Icons.fitness_center_outlined,
                    '${vehicle.weightTons} T',
                  ),
                  if (vehicle.volumeCubicFt != null)
                    _Chip(
                      Icons.square_foot_outlined,
                      '${vehicle.volumeCubicFt!.toStringAsFixed(0)} ft³',
                    ),
                ],
              ),
              const SizedBox(height: 10),
              Align(
                alignment: Alignment.centerRight,
                child: OutlinedButton.icon(
                  onPressed: onStatus,
                  icon: const Icon(Icons.swap_horiz, size: 16),
                  label: const Text(
                    'Update Status',
                    style: TextStyle(fontSize: 12),
                  ),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFF2563EB),
                    side: const BorderSide(
                      color: Color(0xFF2563EB),
                    ),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 6,
                    ),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StatusUpdateSheet extends StatefulWidget {
  final Vehicle vehicle;

  const _StatusUpdateSheet({
    required this.vehicle,
  });

  @override
  State<_StatusUpdateSheet> createState() => _StatusUpdateSheetState();
}

class _StatusUpdateSheetState extends State<_StatusUpdateSheet> {
  bool _loading = false;

  Future<void> _update(String status) async {
    if (_loading) return;

    setState(() => _loading = true);

    try {
      final res = await VehicleService.updateVehicleStatus(
        widget.vehicle.id,
        status,
      );

      if (!mounted) return;

      setState(() => _loading = false);

      if (res['ok'] == true) {
        Navigator.pop(context, true);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              res['message']?.toString() ?? 'Failed to update vehicle status.',
            ),
            backgroundColor: AppTheme.error,
          ),
        );
      }
    } catch (e) {
      if (!mounted) return;

      setState(() => _loading = false);

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Unable to update status: $e'),
          backgroundColor: AppTheme.error,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Update Status — ${widget.vehicle.registrationNumber}',
              style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPrimary,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              'Current: ${widget.vehicle.status}',
              style: const TextStyle(
                fontSize: 13,
                color: AppTheme.textSecondary,
              ),
            ),
            const SizedBox(height: 16),
            if (_loading)
              const Center(
                child: Padding(
                  padding: EdgeInsets.all(12),
                  child: CircularProgressIndicator(
                    color: AppTheme.primary,
                  ),
                ),
              )
            else
              ...VehicleStatus.all.where((s) => s != widget.vehicle.status).map(
                    (status) => ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(
                        Icons.radio_button_unchecked,
                        size: 18,
                        color: AppTheme.textSecondary,
                      ),
                      title: Text(
                        status.replaceAll('_', ' '),
                        style: const TextStyle(fontSize: 14),
                      ),
                      onTap: () => _update(status),
                    ),
                  ),
          ],
        ),
      ),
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
        Icon(
          icon,
          size: 12,
          color: AppTheme.textSecondary,
        ),
        const SizedBox(width: 4),
        Text(
          label,
          style: const TextStyle(
            fontSize: 12,
            color: AppTheme.textSecondary,
          ),
        ),
      ],
    );
  }
}

class VehicleDetailsScreen extends StatefulWidget {
  final String vehicleId;

  const VehicleDetailsScreen({
    super.key,
    required this.vehicleId,
  });

  @override
  State<VehicleDetailsScreen> createState() => _VehicleDetailsScreenState();
}

class _VehicleDetailsScreenState extends State<VehicleDetailsScreen> {
  Vehicle? _vehicle;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (!mounted) return;

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final res = await VehicleService.getVehicleById(
        widget.vehicleId,
      );

      if (!mounted) return;

      if (res['ok'] == true) {
        final vehicle = VehicleService.parseSingle(res);

        setState(() {
          _vehicle = vehicle;
          _loading = false;
          if (vehicle == null) {
            _error = 'Vehicle not found in the API response.';
          }
        });
      } else {
        setState(() {
          _error =
              res['message']?.toString() ?? 'Failed to load vehicle details.';
          _loading = false;
        });
      }
    } catch (e) {
      if (!mounted) return;

      setState(() {
        _error = 'Failed to load vehicle details: $e';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: Text(
          _vehicle?.registrationNumber ?? 'Vehicle Details',
        ),
        backgroundColor: AppTheme.surface,
        elevation: 0,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(
            height: 1,
            color: AppTheme.border,
          ),
        ),
      ),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(
                color: AppTheme.primary,
              ),
            )
          : _error != null
              ? ErrorState(
                  message: _error!,
                  onRetry: _load,
                )
              : _buildContent(),
    );
  }

  Widget _buildContent() {
    final vehicle = _vehicle!;

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        _DetailCard(
          title: 'Vehicle Information',
          children: [
            _DetailRow(
              'Type',
              VehicleType.label(vehicle.vehicleType),
            ),
            _DetailRow('Make', vehicle.make),
            _DetailRow('Model', vehicle.model),
            _DetailRow('Year', '${vehicle.year}'),
            _DetailRow(
              'Registration',
              vehicle.registrationNumber,
            ),
          ],
        ),
        const SizedBox(height: 12),
        _DetailCard(
          title: 'Capacity',
          children: [
            _DetailRow(
              'Weight',
              '${vehicle.weightTons} Tonnes',
            ),
            if (vehicle.volumeCubicFt != null)
              _DetailRow(
                'Volume',
                '${vehicle.volumeCubicFt!.toStringAsFixed(1)} ft³',
              ),
          ],
        ),
        const SizedBox(height: 12),
        _DetailCard(
          title: 'Status',
          children: [
            Row(
              children: [
                const Text(
                  'Current Status:',
                  style: TextStyle(
                    fontSize: 13,
                    color: AppTheme.textSecondary,
                  ),
                ),
                const SizedBox(width: 12),
                StatusBadge(vehicle.status),
              ],
            ),
          ],
        ),
      ],
    );
  }
}

class _DetailCard extends StatelessWidget {
  final String title;
  final List<Widget> children;

  const _DetailCard({
    required this.title,
    required this.children,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: AppTheme.textPrimary,
            ),
          ),
          const Divider(
            height: 16,
            color: AppTheme.border,
          ),
          ...children,
        ],
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  final String label;
  final String value;

  const _DetailRow(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 120,
            child: Text(
              label,
              style: const TextStyle(
                fontSize: 13,
                color: AppTheme.textSecondary,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w500,
                color: AppTheme.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class AddVehicleScreen extends StatefulWidget {
  const AddVehicleScreen({super.key});

  @override
  State<AddVehicleScreen> createState() => _AddVehicleScreenState();
}

class _AddVehicleScreenState extends State<AddVehicleScreen> {
  final _formKey = GlobalKey<FormState>();
  final _makeCtrl = TextEditingController();
  final _modelCtrl = TextEditingController();
  final _yearCtrl = TextEditingController();
  final _regCtrl = TextEditingController();
  final _weightCtrl = TextEditingController();
  final _volCtrl = TextEditingController();

  String _vehicleType = VehicleType.truck;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _makeCtrl.dispose();
    _modelCtrl.dispose();
    _yearCtrl.dispose();
    _regCtrl.dispose();
    _weightCtrl.dispose();
    _volCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate() || _loading) return;

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final res = await VehicleService.createVehicle(
        vehicleType: _vehicleType,
        make: _makeCtrl.text.trim(),
        model: _modelCtrl.text.trim(),
        year: int.parse(_yearCtrl.text.trim()),
        registrationNumber: _regCtrl.text.trim().toUpperCase(),
        weightTons: double.parse(_weightCtrl.text.trim()),
        volumeCubicFt: _volCtrl.text.trim().isEmpty
            ? null
            : double.tryParse(_volCtrl.text.trim()),
      );

      if (!mounted) return;

      setState(() => _loading = false);

      if (res['ok'] == true) {
        Navigator.pop(context, true);
      } else {
        setState(() {
          _error = res['message']?.toString() ?? 'Failed to add vehicle.';
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Failed to add vehicle: $e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: const Text('Add Vehicle'),
        backgroundColor: AppTheme.surface,
        elevation: 0,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              DropdownButtonFormField<String>(
                initialValue: _vehicleType,
                decoration: const InputDecoration(
                  labelText: 'Vehicle Type',
                  prefixIcon: Icon(Icons.category_outlined),
                ),
                items: VehicleType.all.map((type) {
                  return DropdownMenuItem(
                    value: type,
                    child: Text(VehicleType.label(type)),
                  );
                }).toList(),
                onChanged: _loading
                    ? null
                    : (value) {
                        if (value != null) {
                          setState(() => _vehicleType = value);
                        }
                      },
              ),
              const SizedBox(height: 14),
              _field(_makeCtrl, 'Make', 'e.g. Tata'),
              const SizedBox(height: 14),
              _field(_modelCtrl, 'Model', 'e.g. Ace Gold'),
              const SizedBox(height: 14),
              _field(
                _yearCtrl,
                'Manufacturing Year',
                'e.g. 2022',
                number: true,
                validator: (value) {
                  final year = int.tryParse(value ?? '');
                  if (year == null ||
                      year < 1990 ||
                      year > DateTime.now().year) {
                    return 'Enter a valid manufacturing year';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 14),
              _field(
                _regCtrl,
                'Registration Number',
                'e.g. KA01AB1234',
                validator: (value) => (value ?? '').trim().length < 4
                    ? 'Enter a valid registration number'
                    : null,
              ),
              const SizedBox(height: 14),
              _field(
                _weightCtrl,
                'Capacity (Tonnes)',
                'e.g. 5.0',
                number: true,
                validator: (value) {
                  final weight = double.tryParse(value ?? '');
                  if (weight == null || weight < 0.5 || weight > 40) {
                    return 'Enter capacity between 0.5 and 40 tonnes';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 14),
              _field(
                _volCtrl,
                'Volume (ft³) - optional',
                'e.g. 100',
                number: true,
                validator: (value) {
                  if ((value ?? '').trim().isNotEmpty &&
                      (double.tryParse(value!) == null ||
                          double.parse(value) <= 0)) {
                    return 'Enter a valid positive volume';
                  }
                  return null;
                },
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(
                  _error!,
                  style: const TextStyle(color: AppTheme.error),
                ),
              ],
              const SizedBox(height: 20),
              ElevatedButton(
                onPressed: _loading ? null : _submit,
                child: _loading
                    ? const SizedBox(
                        height: 20,
                        width: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Text('Add Vehicle'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _field(
    TextEditingController controller,
    String label,
    String hint, {
    bool number = false,
    String? Function(String?)? validator,
  }) {
    return TextFormField(
      controller: controller,
      keyboardType:
          number ? const TextInputType.numberWithOptions(decimal: true) : null,
      decoration: InputDecoration(
        labelText: label,
        hintText: hint,
      ),
      validator: validator ??
          (value) => (value == null || value.trim().isEmpty)
              ? 'This field is required'
              : null,
    );
  }
}
