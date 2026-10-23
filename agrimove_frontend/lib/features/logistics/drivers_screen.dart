import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/driver.dart';
import '../../services/driver_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';

class DriversScreen extends StatefulWidget {
  const DriversScreen({super.key});

  @override
  State<DriversScreen> createState() => _DriversScreenState();
}

class _DriversScreenState extends State<DriversScreen> {
  List<Driver> _drivers = [];
  bool _loading = true;
  String? _error;
  String? _filterAvailability;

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
    final res = await DriverService.listDrivers(
        availability: _filterAvailability, limit: 100);
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _drivers = DriverService.parseList(res);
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
      body: Column(
        children: [
          _buildHeader(),
          _buildFilter(),
          Expanded(child: _buildList()),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openAddDriver(),
        backgroundColor: const Color(0xFFF59E0B),
        icon: const Icon(Icons.person_add_outlined),
        label: const Text('Add Driver'),
      ),
    );
  }

  Widget _buildHeader() {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
      color: AppTheme.surface,
      child: const Row(
        children: [
          Icon(Icons.people_outline, size: 20, color: Color(0xFFF59E0B)),
          SizedBox(width: 8),
          Text('My Drivers',
              style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary)),
        ],
      ),
    );
  }

  Widget _buildFilter() {
    final options = [null, ...DriverAvailability.all];
    return SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        itemCount: options.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (_, i) {
          final s = options[i];
          final sel = _filterAvailability == s;
          return GestureDetector(
            onTap: () {
              setState(() => _filterAvailability = s);
              _load();
            },
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              decoration: BoxDecoration(
                color: sel ? const Color(0xFFF59E0B) : AppTheme.surface,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(
                    color: sel ? const Color(0xFFF59E0B) : AppTheme.border),
              ),
              child: Center(
                child: Text(
                  s == null ? 'All' : DriverAvailability.label(s),
                  style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                      color: sel ? Colors.white : AppTheme.textPrimary),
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
          child: CircularProgressIndicator(color: AppTheme.primary));
    }
    if (_error != null) return ErrorState(message: _error!, onRetry: _load);
    if (_drivers.isEmpty) {
      return EmptyState(
        icon: Icons.people_outline,
        title: 'No drivers yet',
        subtitle: 'Register a driver using their user account.',
        actionLabel: 'Add Driver',
        onAction: _openAddDriver,
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      color: AppTheme.primary,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _drivers.length,
        itemBuilder: (_, i) => _DriverCard(
          driver: _drivers[i],
          onTap: () => _openDetails(_drivers[i]),
          onAvailability: () => _openAvailabilityUpdate(_drivers[i]),
        ),
      ),
    );
  }

  void _openAddDriver() async {
    final added = await Navigator.push<bool>(
      context,
      MaterialPageRoute(builder: (_) => const AddDriverScreen()),
    );
    if (added == true) _load();
  }

  void _openDetails(Driver d) async {
    await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => DriverDetailsScreen(driver: d)),
    );
    _load();
  }

  void _openAvailabilityUpdate(Driver d) async {
    final updated = await showModalBottomSheet<bool>(
      context: context,
      builder: (_) => _AvailabilitySheet(driver: d),
    );
    if (updated == true) _load();
  }
}

// ── Driver Card ─────────────────────────────────────────────────────────────────

class _DriverCard extends StatelessWidget {
  final Driver driver;
  final VoidCallback onTap;
  final VoidCallback onAvailability;
  const _DriverCard({
    required this.driver,
    required this.onTap,
    required this.onAvailability,
  });

  @override
  Widget build(BuildContext context) {
    final name = driver.fullName ?? driver.licenseNumber;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 0,
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: AppTheme.border)),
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
                  CircleAvatar(
                    radius: 20,
                    backgroundColor: const Color(0xFFFFFBEB),
                    child: Text(
                      name.isNotEmpty ? name[0].toUpperCase() : '?',
                      style: const TextStyle(
                          color: Color(0xFFF59E0B),
                          fontWeight: FontWeight.bold),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(name,
                            style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                                color: AppTheme.textPrimary)),
                        Text(driver.licenseNumber,
                            style: const TextStyle(
                                fontSize: 12, color: AppTheme.textSecondary)),
                      ],
                    ),
                  ),
                  StatusBadge(driver.availability),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  _InfoChip(Icons.badge_outlined, driver.licenseType),
                  const SizedBox(width: 12),
                  _InfoChip(Icons.star_outline,
                      driver.ratingAverage.toStringAsFixed(1)),
                  const SizedBox(width: 12),
                  _InfoChip(Icons.local_shipping_outlined,
                      '${driver.totalTrips} trips'),
                ],
              ),
              const SizedBox(height: 10),
              Align(
                alignment: Alignment.centerRight,
                child: OutlinedButton.icon(
                  onPressed: onAvailability,
                  icon: const Icon(Icons.swap_horiz, size: 14),
                  label: const Text('Availability',
                      style: TextStyle(fontSize: 12)),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFFF59E0B),
                    side: const BorderSide(color: Color(0xFFF59E0B)),
                    minimumSize: Size.zero,
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8)),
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

// ── Availability bottom sheet ───────────────────────────────────────────────────

class _AvailabilitySheet extends StatefulWidget {
  final Driver driver;
  const _AvailabilitySheet({required this.driver});

  @override
  State<_AvailabilitySheet> createState() => _AvailabilitySheetState();
}

class _AvailabilitySheetState extends State<_AvailabilitySheet> {
  bool _loading = false;

  Future<void> _update(String av) async {
    setState(() => _loading = true);
    final res = await DriverService.updateAvailability(widget.driver.id, av);
    if (!mounted) return;
    setState(() => _loading = false);
    if (res['ok'] == true) {
      Navigator.pop(context, true);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(res['message']?.toString() ?? 'Failed'),
        backgroundColor: AppTheme.error,
      ));
    }
  }

  @override
  Widget build(BuildContext context) {
    final name = widget.driver.fullName ?? widget.driver.licenseNumber;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Update Availability — $name',
                style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                    color: AppTheme.textPrimary)),
            const SizedBox(height: 4),
            Text(
                'Current: ${DriverAvailability.label(widget.driver.availability)}',
                style: const TextStyle(
                    fontSize: 13, color: AppTheme.textSecondary)),
            const SizedBox(height: 16),
            if (_loading)
              const Center(
                  child: CircularProgressIndicator(color: AppTheme.primary))
            else
              ...DriverAvailability.all
                  .where((a) => a != widget.driver.availability)
                  .map((a) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(Icons.radio_button_unchecked,
                            size: 18, color: AppTheme.textSecondary),
                        title: Text(DriverAvailability.label(a),
                            style: const TextStyle(fontSize: 14)),
                        onTap: () => _update(a),
                      )),
          ],
        ),
      ),
    );
  }
}

// ── Driver Details Screen ───────────────────────────────────────────────────────

class DriverDetailsScreen extends StatelessWidget {
  final Driver driver;
  const DriverDetailsScreen({super.key, required this.driver});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: Text(driver.fullName ?? driver.licenseNumber),
        backgroundColor: AppTheme.surface,
        elevation: 0,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: AppTheme.border),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          _DetailCard(title: 'Driver Information', children: [
            if (driver.fullName != null) _DetailRow('Name', driver.fullName!),
            if (driver.email != null) _DetailRow('Email', driver.email!),
            if (driver.phone != null) _DetailRow('Phone', driver.phone!),
            if (driver.employeeId != null && driver.employeeId!.isNotEmpty)
              _DetailRow('Employee ID', driver.employeeId!),
          ]),
          const SizedBox(height: 12),
          _DetailCard(title: 'License', children: [
            _DetailRow('License Number', driver.licenseNumber),
            _DetailRow('License Type', driver.licenseType),
            _DetailRow(
                'Expiry',
                driver.licenseExpiry.isNotEmpty
                    ? _fmtDate(driver.licenseExpiry)
                    : 'N/A'),
          ]),
          const SizedBox(height: 12),
          _DetailCard(title: 'Status & Performance', children: [
            Row(children: [
              const Text('Availability:',
                  style:
                      TextStyle(fontSize: 13, color: AppTheme.textSecondary)),
              const SizedBox(width: 12),
              StatusBadge(driver.availability),
            ]),
            const SizedBox(height: 8),
            Row(children: [
              const Text('Verification:',
                  style:
                      TextStyle(fontSize: 13, color: AppTheme.textSecondary)),
              const SizedBox(width: 12),
              StatusBadge(driver.verificationStatus),
            ]),
            const SizedBox(height: 8),
            _DetailRow('Total Trips', '${driver.totalTrips}'),
            _DetailRow(
                'Rating', '${driver.ratingAverage.toStringAsFixed(1)} / 5.0'),
          ]),
        ],
      ),
    );
  }

  String _fmtDate(String iso) {
    try {
      final d = DateTime.parse(iso);
      return '${d.day.toString().padLeft(2, '0')}/'
          '${d.month.toString().padLeft(2, '0')}/'
          '${d.year}';
    } catch (_) {
      return iso;
    }
  }
}

// ── Add Driver Screen ───────────────────────────────────────────────────────────

class AddDriverScreen extends StatefulWidget {
  const AddDriverScreen({super.key});

  @override
  State<AddDriverScreen> createState() => _AddDriverScreenState();
}

class _AddDriverScreenState extends State<AddDriverScreen> {
  final _formKey = GlobalKey<FormState>();
  final _userIdCtrl = TextEditingController();
  final _licenseCtrl = TextEditingController();
  final _expiryCtrl = TextEditingController();
  final _empIdCtrl = TextEditingController();

  String _licenseType = LicenseType.lmv;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _userIdCtrl.dispose();
    _licenseCtrl.dispose();
    _expiryCtrl.dispose();
    _empIdCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.now().add(const Duration(days: 365)),
      firstDate: DateTime.now().add(const Duration(days: 1)),
      lastDate: DateTime.now().add(const Duration(days: 365 * 20)),
    );
    if (picked != null) {
      _expiryCtrl.text = picked.toIso8601String().split('T').first;
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await DriverService.createDriver(
      userId: _userIdCtrl.text.trim(),
      licenseNumber: _licenseCtrl.text.trim().toUpperCase(),
      licenseType: _licenseType,
      licenseExpiry: _expiryCtrl.text.trim(),
      employeeId:
          _empIdCtrl.text.trim().isNotEmpty ? _empIdCtrl.text.trim() : null,
    );
    if (!mounted) return;
    setState(() => _loading = false);
    if (res['ok'] == true) {
      Navigator.pop(context, true);
    } else {
      setState(
          () => _error = res['message']?.toString() ?? 'Failed to add driver.');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: const Text('Add Driver'),
        backgroundColor: AppTheme.surface,
        elevation: 0,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: AppTheme.border),
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: AppTheme.surface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppTheme.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextFormField(
                      controller: _userIdCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Driver User ID (UUID)',
                        hintText: 'PostgreSQL user UUID of the driver',
                        prefixIcon: Icon(Icons.fingerprint_outlined),
                        helperText:
                            'Use an existing active account with the DRIVER role.',
                        helperMaxLines: 2,
                      ),
                      validator: (v) =>
                          (v?.trim().isEmpty ?? true) ? 'Required' : null,
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _licenseCtrl,
                      decoration: const InputDecoration(
                        labelText: 'License Number',
                        hintText: 'e.g. MH0220240123456',
                        prefixIcon: Icon(Icons.credit_card_outlined),
                        helperText: '2 letters + 13 digits',
                      ),
                      validator: (v) {
                        final clean = v?.trim().toUpperCase() ?? '';
                        if (!RegExp(r'^[A-Z]{2}[0-9]{13}$').hasMatch(clean)) {
                          return 'Must be 2 letters followed by 13 digits';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 14),
                    const Text('License Type',
                        style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w500,
                            color: AppTheme.textPrimary)),
                    const SizedBox(height: 8),
                    DropdownButtonFormField<String>(
                      initialValue: _licenseType,
                      decoration: const InputDecoration(
                          prefixIcon: Icon(Icons.badge_outlined)),
                      items: LicenseType.all
                          .map((t) => DropdownMenuItem(
                                value: t,
                                child: Text(t),
                              ))
                          .toList(),
                      onChanged: (v) => setState(() => _licenseType = v!),
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _expiryCtrl,
                      readOnly: true,
                      onTap: _pickDate,
                      decoration: const InputDecoration(
                        labelText: 'License Expiry Date',
                        prefixIcon: Icon(Icons.event_outlined),
                        hintText: 'Tap to pick',
                      ),
                      validator: (v) => (v?.trim().isEmpty ?? true)
                          ? 'Select expiry date'
                          : null,
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _empIdCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Employee ID (optional)',
                        prefixIcon: Icon(Icons.numbers_outlined),
                      ),
                    ),
                  ],
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                _ErrorBanner(_error!),
              ],
              const SizedBox(height: 20),
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFF59E0B)),
                onPressed: _loading ? null : _submit,
                child: _loading
                    ? const SizedBox(
                        height: 20,
                        width: 20,
                        child: CircularProgressIndicator(
                            color: Colors.white, strokeWidth: 2))
                    : const Text('Add Driver'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ── Info chip ───────────────────────────────────────────────────────────────────

class _InfoChip extends StatelessWidget {
  final IconData icon;
  final String label;
  const _InfoChip(this.icon, this.label);

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 12, color: AppTheme.textSecondary),
        const SizedBox(width: 4),
        Text(label,
            style:
                const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
      ],
    );
  }
}

// ── Shared helper widgets (also used by vehicles_screen.dart) ─────────────────

class _DetailCard extends StatelessWidget {
  final String title;
  final List<Widget> children;
  const _DetailCard({required this.title, required this.children});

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
          Text(title,
              style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary)),
          const Divider(height: 16, color: AppTheme.border),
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
            child: Text(label,
                style: const TextStyle(
                    fontSize: 13, color: AppTheme.textSecondary)),
          ),
          Expanded(
            child: Text(value,
                style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                    color: AppTheme.textPrimary)),
          ),
        ],
      ),
    );
  }
}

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
            child: Text(message,
                style: const TextStyle(color: AppTheme.error, fontSize: 13)),
          ),
        ],
      ),
    );
  }
}
