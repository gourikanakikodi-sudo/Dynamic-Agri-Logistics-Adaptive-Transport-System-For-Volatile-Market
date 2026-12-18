import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/crop.dart';
import '../models/booking.dart';
import '../models/user.dart';
import 'dart:async';

import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/widgets.dart';

class AgentDashboard extends StatefulWidget {
  const AgentDashboard({super.key});

  @override
  State<AgentDashboard> createState() => _AgentDashboardState();
}

class _AgentDashboardState extends State<AgentDashboard>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  List<TransportBooking> _bookings = [];
  List<CropListing> _crops = [];
  List<Map<String, dynamic>> _fleet = [];
  Map<String, Map<String, dynamic>> _records = {};
  bool _runOnly = false,
      _initialized = false,
      _saving = false,
      _refreshing = false;
  Timer? _poll;
  bool _providerOperationsEnabled = false;
  bool _loading = true;
  String? _errorMessage;

  // Search & Filter state for Booking Management
  String _statusFilter = 'ALL';
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 7, vsync: this);
    _searchController.addListener(() {
      setState(
          () => _searchQuery = _searchController.text.trim().toLowerCase());
    });
    _loadData();
    _poll = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted &&
          !_loading &&
          !_saving &&
          !_refreshing &&
          _providerOperationsEnabled) _loadData(silent: true);
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    _tabController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadData({bool silent = false}) async {
    final authService = Provider.of<AuthService>(context, listen: false);
    final token = authService.token;
    if (token == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }

    _refreshing = true;
    if (!silent)
      setState(() {
        _loading = true;
        _errorMessage = null;
      });
    try {
      final data = await ApiService.agentOperations(token);
      final crops = silent ? _crops : await ApiService.getCrops(token);
      if (!mounted) return;
      setState(() {
        _records = {
          for (final row in _rows(data['bookings'])) row['id'] as String: row
        };
        _fleet = _rows(data['vehicles']);
        if (!_initialized)
          _runOnly = _records.values.any((r) => r['run'] == 'Karnataka demo');
        _initialized = true;
        _applyFilter();
        _crops = crops;
        _providerOperationsEnabled = true;
        _loading = false;
        _errorMessage = null;
      });
    } catch (e) {
      if (mounted)
        setState(() {
          _loading = false;
          _providerOperationsEnabled = false;
          _errorMessage = e.toString();
        });
    } finally {
      _refreshing = false;
    }
  }

  // --- ACTIONS ---

  Future<void> _acceptBooking(TransportBooking booking) async {
    if (!_providerOperationsEnabled) return;
    final token = Provider.of<AuthService>(context, listen: false).token;
    if (token == null) return;

    try {
      await ApiService.updateBookingStatus(token, booking.id, 'ACCEPTED');
      if (mounted) {
        _loadData();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
                'Booking #${booking.id.substring(0, booking.id.length > 8 ? 8 : booking.id.length)} accepted.'),
            backgroundColor: AppColors.successGreen,
            behavior: SnackBarBehavior.floating,
            action: SnackBarAction(
              label: 'Dispatch Now',
              textColor: Colors.white,
              onPressed: () => _showDispatchDialog(booking),
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
              content: Text('Failed to accept: $e'),
              backgroundColor: AppColors.errorRed),
        );
      }
    }
  }

  Future<void> _showRejectDialog(TransportBooking booking) async {
    if (!_providerOperationsEnabled) return;
    final reasonController = TextEditingController();
    final formKey = GlobalKey<FormState>();

    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.cancel_outlined, color: AppColors.errorRed),
            SizedBox(width: 8),
            Text('Reject Freight Request',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          ],
        ),
        content: Form(
          key: formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Are you sure you want to reject booking from ${booking.requesterName ?? "Farmer"} for ${booking.totalWeightKg.toStringAsFixed(0)} kg of ${booking.cropName ?? "produce"}?',
                style: const TextStyle(fontSize: 14, color: AppColors.textBody),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: reasonController,
                decoration: const InputDecoration(
                  labelText: 'Reason for rejection (optional)',
                  hintText:
                      'e.g. No suitable vehicles available for this route',
                ),
                maxLines: 2,
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style:
                ElevatedButton.styleFrom(backgroundColor: AppColors.errorRed),
            onPressed: () async {
              Navigator.pop(ctx);
              final token =
                  Provider.of<AuthService>(context, listen: false).token;
              if (token != null) {
                try {
                  await ApiService.updateBookingStatus(
                      token, booking.id, 'REJECTED',
                      reason: reasonController.text.trim());
                  if (mounted) {
                    _loadData();
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        content: Text('Booking request rejected.'),
                        backgroundColor: AppColors.errorRed,
                        behavior: SnackBarBehavior.floating,
                      ),
                    );
                  }
                } catch (e) {
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                          content: Text('Rejection failed: $e'),
                          backgroundColor: AppColors.errorRed),
                    );
                  }
                }
              }
            },
            child: const Text('Confirm Reject'),
          ),
        ],
      ),
    );
  }

  void _showBookingDetails(TransportBooking booking) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => SingleChildScrollView(
          child: Container(
        padding: const EdgeInsets.all(24),
        decoration: const BoxDecoration(
          color: AppColors.surfaceWhite,
          borderRadius: BorderRadius.vertical(
              top: Radius.circular(AppDimensions.radiusLg)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    'Booking Details: #${booking.id.substring(0, booking.id.length > 8 ? 8 : booking.id.length)}',
                    style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                        color: AppColors.textDark),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                StatusBadge(status: booking.status),
              ],
            ),
            const Divider(height: 24),
            _buildDetailRow(Icons.person_outline, 'Farmer / Requester',
                booking.requesterName ?? booking.requesterId),
            _buildDetailRow(Icons.eco_outlined, 'Produce Item',
                booking.cropName ?? 'Agricultural Produce'),
            _buildDetailRow(
                Icons.pin_drop_outlined, 'Origin (Farm)', booking.origin),
            _buildDetailRow(Icons.location_on_outlined, 'Destination Hub',
                booking.destination),
            _buildDetailRow(Icons.scale_outlined, 'Cargo Weight',
                '${booking.totalWeightKg.toStringAsFixed(0)} kg (${(booking.totalWeightKg / 100).toStringAsFixed(1)} quintals)'),
            _buildDetailRow(Icons.local_shipping_outlined, 'Vehicle Required',
                booking.vehicleTypeRequired),
            _buildDetailRow(Icons.currency_rupee, 'Estimated Fare',
                '₹${booking.estimatedCost.toStringAsFixed(0)}'),
            if (booking.targetDeliveryDate != null)
              _buildDetailRow(Icons.event_outlined, 'Target Delivery',
                  _date(booking.targetDeliveryDate)),
            if (_info(booking)['base'] != null)
              _buildDetailRow(
                  Icons.calculate_outlined,
                  'Base \u00d7 multiplier',
                  "${_money(_info(booking)['base'])} \u00d7 ${_info(booking)['multiplier'] ?? 1}"),
            if (_info(booking)['invoice'] != null)
              _buildDetailRow(Icons.receipt_long, 'Invoice',
                  "${_info(booking)['invoice']} \u00b7 ${_payment(_info(booking)['payment'])}"),
            if (_info(booking)['tripId'] != null)
              TextButton.icon(
                  onPressed: () => _history(booking),
                  icon: const Icon(Icons.history),
                  label: const Text('Tracking history')),
            if (booking.driverName != null)
              _buildDetailRow(Icons.badge_outlined, 'Assigned Driver',
                  '${booking.driverName} (${bVehicleDisplay(booking)})'),
            const SizedBox(height: 20),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                if (_providerOperationsEnabled &&
                    (booking.status == 'REQUESTED' ||
                        booking.status == 'PENDING')) ...[
                  OutlinedButton(
                    onPressed: () {
                      Navigator.pop(ctx);
                      _showRejectDialog(booking);
                    },
                    style: OutlinedButton.styleFrom(
                        foregroundColor: AppColors.errorRed),
                    child: const Text('Reject'),
                  ),
                  const SizedBox(width: 12),
                  ElevatedButton(
                    onPressed: () {
                      Navigator.pop(ctx);
                      _acceptBooking(booking);
                    },
                    style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.primaryGreen),
                    child: const Text('Accept Booking'),
                  ),
                ] else if (_providerOperationsEnabled &&
                    booking.status == 'ACCEPTED') ...[
                  ElevatedButton.icon(
                    onPressed: () {
                      Navigator.pop(ctx);
                      _showDispatchDialog(booking);
                    },
                    icon: const Icon(Icons.send_rounded, size: 18),
                    label: const Text('Dispatch Driver & Fleet'),
                    style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.primaryGreen),
                  ),
                ] else ...[
                  ElevatedButton(
                    onPressed: () => Navigator.pop(ctx),
                    child: const Text('Close'),
                  ),
                ],
              ],
            ),
          ],
        ),
      )),
    );
  }

  String bVehicleDisplay(TransportBooking b) => b.vehiclePlate ?? 'Fleet Truck';

  Widget _buildDetailRow(IconData icon, String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: AppColors.primaryGreen),
          const SizedBox(width: 10),
          SizedBox(
            width: 130,
            child: Text(label,
                style:
                    const TextStyle(fontSize: 13, color: AppColors.textMuted)),
          ),
          Expanded(
            child: Text(value,
                style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textDark)),
          ),
        ],
      ),
    );
  }

  Map<String, dynamic> _info(TransportBooking b) => _records[b.id]!;
  List<Map<String, dynamic>> _rows(dynamic value) =>
      (value as List).cast<Map<String, dynamic>>();
  String _date(dynamic value) =>
      DateTime.tryParse('$value')?.toLocal().toString().substring(0, 16) ??
      'Not scheduled';
  String _money(num value) =>
      '\u20b9${value.toStringAsFixed(value % 1 == 0 ? 0 : 2)}';
  String _payment(dynamic value) => switch (value) {
        'ISSUED' => 'Pending',
        'DRAFT' => 'Draft',
        'OVERDUE' => 'Overdue',
        'PAID' => 'Paid',
        _ => '$value'
      };
  double get _revenue => _bookings
      .where((b) => b.status == 'DELIVERED')
      .fold<double>(0, (sum, b) => sum + b.estimatedCost);
  void _applyFilter() {
    _bookings = _records.values
        .where((row) => !_runOnly || row['run'] == 'Karnataka demo')
        .map(TransportBooking.fromJson)
        .toList();
  }

  Future<void> _action(
      TransportBooking booking, Map<String, dynamic> body) async {
    final token = context.read<AuthService>().token;
    if (token == null || _saving) return;
    _saving = true;
    try {
      await ApiService.agentAction(token, booking.id, body);
      if (!mounted) return;
      await _loadData();
      if (!mounted) return;
      _tabController.animateTo(2);
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Shipment updated')));
    } catch (e) {
      if (mounted)
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      _saving = false;
    }
  }

  Future<void> _showDispatchDialog(TransportBooking booking) async {
    if (!_providerOperationsEnabled || !_records.containsKey(booking.id))
      return;
    final data = _info(booking);
    final options = _rows(data['options']);
    final swap = data['tripId'] != null;
    final selected = await showDialog<Map<String, dynamic>>(
        context: context,
        builder: (ctx) => SimpleDialog(
                title: Text(swap ? 'Reassign shipment' : 'Dispatch shipment'),
                children: [
                  Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 24),
                      child: Text(
                          '${booking.cropName} \u00b7 ${booking.totalWeightKg.round()} kg \u00b7 ${_money(booking.estimatedCost)} agreed\n'
                          'Ranked by capacity, proximity and crop suitability. Estimates use approximate road distance.')),
                  if (options.isEmpty)
                    const Padding(
                        padding: EdgeInsets.all(24),
                        child:
                            Text('No suitable vehicle and driver available.')),
                  for (final v in options)
                    ListTile(
                        leading: CircleAvatar(
                            backgroundColor: AppColors.accentSage,
                            child: Text("${v['score']}")),
                        title: Text(
                            "${v['licensePlate']} \u00b7 ${v['driverName']}"),
                        subtitle: Text(
                            "${v['vehicleType']} \u00b7 ${v['capacityKg'].round()} kg \u00b7 ${v['km'] ?? '-'} km away"
                            "${v['estimate'] == null ? '' : '\nEstimated freight ${_money(v['estimate'])}'}"),
                        onTap: () => Navigator.pop(ctx, v)),
                  TextButton(
                      onPressed: () => Navigator.pop(ctx),
                      child: const Text('Cancel'))
                ]));
    if (selected == null || !mounted) return;
    final confirm = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
                title: Text(swap ? 'Confirm reassignment' : 'Confirm dispatch'),
                content: Text(
                    "${selected['driverName']} \u00b7 ${selected['licensePlate']}\n${booking.origin} \u2192 ${booking.destination}\nAgreed freight ${_money(booking.estimatedCost)}"),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(ctx),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: const Text('Confirm'))
                ]));
    if (confirm == true && mounted)
      await _action(booking, {
        'action': swap ? 'reassign' : 'dispatch',
        if (swap) 'tripId': data['tripId'],
        'vehicleId': selected['id'],
        'driverId': selected['driverId']
      });
  }

  Future<void> _incident(TransportBooking b, bool delay) async {
    final form = GlobalKey<FormState>();
    var details = '';
    int? minutes;
    final tripId = _info(b)['tripId'];
    final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
                scrollable: true,
                title: Text(delay ? 'Report delay' : 'Report breakdown'),
                content: Form(
                    key: form,
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      if (delay)
                        TextFormField(
                            decoration: const InputDecoration(
                                labelText: 'Total delay (minutes)'),
                            keyboardType: TextInputType.number,
                            validator: (v) {
                              minutes = int.tryParse(v ?? '');
                              return (minutes ?? 0) < 1 || minutes! > 1440
                                  ? 'Enter 1 to 1440 minutes'
                                  : null;
                            }),
                      if (!delay)
                        const Text(
                            'The vehicle will enter maintenance. Use Reassign to move the load to a replacement.'),
                      TextFormField(
                          maxLength: 300,
                          decoration: const InputDecoration(
                              labelText: 'Incident details'),
                          validator: (v) {
                            details = v?.trim() ?? '';
                            return details.isEmpty
                                ? 'Describe the incident'
                                : null;
                          })
                    ])),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(ctx),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () {
                        if (form.currentState!.validate())
                          Navigator.pop(ctx, true);
                      },
                      child: const Text('Report'))
                ]));
    if (ok == true && mounted)
      await _action(b, {
        'action': delay ? 'delay' : 'breakdown',
        'tripId': tripId,
        'notes': details,
        if (delay) 'minutes': minutes
      });
  }

  void _history(TransportBooking b) {
    final rows = _rows(_info(b)['history']);
    showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        builder: (ctx) => FractionallySizedBox(
            heightFactor: 0.72,
            child: SafeArea(
                child: ListView(padding: const EdgeInsets.all(20), children: [
              ListTile(
                  title: Text('${b.cropName} \u00b7 Tracking history'),
                  subtitle: Text('${b.origin} \u2192 ${b.destination}'),
                  trailing: IconButton(
                      icon: const Icon(Icons.close),
                      onPressed: () => Navigator.pop(ctx))),
              if (rows.isEmpty)
                const Text('Waiting for the first tracking update.'),
              for (final e in rows)
                ListTile(
                    leading: Icon(Icons.location_on,
                        color: e['type'] == 'EXCEPTION'
                            ? AppColors.errorRed
                            : AppColors.primaryGreen),
                    title: Text("${e['type']} \u00b7 ${_date(e['at'])}"),
                    subtitle: Text([
                      e['place'],
                      if (e['lat'] != null) "${e['lat']}, ${e['lng']}",
                      e['notes']
                    ].whereType<String>().join(' \u00b7 ')))
            ]))));
  }

  Widget _fleetTab() => ListView(padding: const EdgeInsets.all(16), children: [
        SectionHeader(
            title: 'Vehicles and drivers',
            subtitle: '${_fleet.length} vehicles in the provider fleet'),
        if (_fleet.isEmpty) const Text('No vehicles registered.'),
        for (final v in _fleet)
          Card(
              child: ListTile(
                  leading: const Icon(Icons.local_shipping,
                      color: AppColors.primaryGreen),
                  title: Text(
                      "${v['licensePlate']} \u00b7 ${v['make']} ${v['model']}"),
                  subtitle: Text(
                      "${v['vehicleType']} \u00b7 ${v['capacityKg'].round()} kg \u00b7 ${v['status']}\n${v['driverName'] ?? 'Unpaired'} \u00b7 ${v['availability'] ?? 'No driver'}")))
      ]);
  Widget _invoiceTab() {
    final invoices =
        _bookings.where((b) => _info(b)['invoice'] != null).toList();
    return ListView(padding: const EdgeInsets.all(16), children: [
      SectionHeader(
          title: 'Freight invoices',
          subtitle:
              '${invoices.length} invoices \u00b7 ${_money(_revenue)} earned on delivered loads'),
      if (invoices.isEmpty) const Text('No invoices for these bookings.'),
      for (final b in invoices)
        Builder(builder: (_) {
          final row = _info(b);
          return Card(
              child: ListTile(
                  onTap: () => _showBookingDetails(b),
                  leading: Icon(Icons.receipt_long,
                      color: row['payment'] == 'OVERDUE'
                          ? AppColors.errorRed
                          : AppColors.primaryGreen),
                  title: Text("${row['invoice']} \u00b7 ${b.cropName}"),
                  subtitle: Text(
                      "${b.origin} \u2192 ${b.destination}\n${row['due'] == null ? 'Awaiting issue' : 'Due ${_date(row['due'])}'}"),
                  trailing: Column(mainAxisSize: MainAxisSize.min, children: [
                    Text(_money(row['amount'])),
                    Text(_payment(row['payment']))
                  ])));
        })
    ]);
  }
  // --- BUILD METHOD ---

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthService>(context);
    final user = auth.currentUser;

    // Categorized Bookings
    final pendingBookings = _bookings
        .where((b) => b.status == 'REQUESTED' || b.status == 'PENDING')
        .toList();
    final acceptedBookings =
        _bookings.where((b) => b.status == 'ACCEPTED').toList();
    final activeShipments = _bookings
        .where((b) => b.status == 'ASSIGNED' || b.status == 'IN_TRANSIT')
        .toList();

    return Scaffold(
      backgroundColor: AppColors.backgroundLight,
      appBar: AppBar(
        title: const Text('Logistics Dispatch Console'),
        backgroundColor: AppColors.primaryGreen,
        foregroundColor: Colors.white,
        actions: [
          if (_records.values.any((r) => r['run'] == 'Karnataka demo'))
            PopupMenuButton<bool>(
                tooltip: 'Select booking scope',
                initialValue: _runOnly,
                onSelected: (value) => setState(() {
                      _runOnly = value;
                      _applyFilter();
                    }),
                itemBuilder: (_) => const [
                      PopupMenuItem(value: true, child: Text('Karnataka demo')),
                      PopupMenuItem(
                          value: false, child: Text('All provider bookings'))
                    ],
                icon: const Icon(Icons.filter_list)),
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh Data',
            onPressed: _loadData,
          ),
          IconButton(
            icon: const Icon(Icons.logout_rounded),
            tooltip: 'Sign Out',
            onPressed: () => auth.logout(),
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          isScrollable: true,
          indicatorColor: Colors.white,
          indicatorWeight: 3,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          labelStyle:
              const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
          tabs: [
            Tab(
              icon: Badge(
                label: Text('${pendingBookings.length}'),
                isLabelVisible: pendingBookings.isNotEmpty,
                child: const Icon(Icons.mark_email_unread_outlined),
              ),
              text: 'Incoming Requests',
            ),
            Tab(
              icon: Badge(
                label: Text('${acceptedBookings.length}'),
                isLabelVisible: acceptedBookings.isNotEmpty,
                child: const Icon(Icons.local_shipping_rounded),
              ),
              text: 'Dispatch Console',
            ),
            Tab(
              icon: Badge(
                label: Text('${activeShipments.length}'),
                isLabelVisible: activeShipments.isNotEmpty,
                child: const Icon(Icons.alt_route_rounded),
              ),
              text: 'Active Shipments',
            ),
            const Tab(
              icon: Icon(Icons.assignment_rounded),
              text: 'All Bookings',
            ),
            Tab(
              icon: Badge(
                label: Text('${_crops.length}'),
                isLabelVisible: _crops.isNotEmpty,
                child: const Icon(Icons.eco_rounded),
              ),
              text: 'Public Produce',
            ),
            const Tab(icon: Icon(Icons.local_shipping_outlined), text: 'Fleet'),
            const Tab(
                icon: Icon(Icons.receipt_long_outlined), text: 'Invoices'),
          ],
        ),
      ),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(color: AppColors.primaryGreen))
          : _errorMessage != null
              ? Center(
                  child: AppErrorState(
                    title: 'Failed to load logistics data',
                    message: _errorMessage!,
                    onRetry: _loadData,
                  ),
                )
              : TabBarView(
                  controller: _tabController,
                  children: [
                    // TAB 1: INCOMING REQUESTS
                    _buildIncomingRequestsTab(pendingBookings, user),

                    // TAB 2: DISPATCH CONSOLE (Accepted requests ready for driver/vehicle pairing)
                    _buildDispatchConsoleTab(acceptedBookings),

                    // TAB 3: ACTIVE SHIPMENTS & MONITORING
                    _buildActiveShipmentsTab(activeShipments),

                    // TAB 4: ALL BOOKINGS DIRECTORY
                    _buildAllBookingsTab(),

                    // TAB 5: PUBLIC PRODUCE MARKETPLACE
                    _buildPublicProduceTab(),
                    _fleetTab(), _invoiceTab(),
                  ],
                ),
    );
  }

  // --- TAB 1: INCOMING REQUESTS ---

  Widget _buildIncomingRequestsTab(
      List<TransportBooking> pendingBookings, User? user) {
    final pendingCount = pendingBookings.length;
    final acceptedCount = _bookings.where((b) => b.status == 'ACCEPTED').length;
    final activeCount = _bookings.where((b) => b.status == 'IN_TRANSIT').length;
    final assignedCount = _bookings.where((b) => b.status == 'ASSIGNED').length;
    final completedCount =
        _bookings.where((b) => b.status == 'DELIVERED').length;
    final rejectedCount = _bookings
        .where((b) => b.status == 'REJECTED' || b.status == 'CANCELLED')
        .length;

    return RefreshIndicator(
      onRefresh: _loadData,
      color: AppColors.primaryGreen,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: MaxContentWidth(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Welcome Header
              _buildWelcomeCard(user, pendingCount),
              const SizedBox(height: AppDimensions.spacingMd),

              if (_records.values.any((r) => r['run'] == 'Karnataka demo'))
                Wrap(spacing: 8, children: [
                  for (final choice in [true, false])
                    ChoiceChip(
                        label: Text(choice
                            ? 'Karnataka demo'
                            : 'All provider bookings'),
                        selected: _runOnly == choice,
                        onSelected: (_) => setState(() {
                              _runOnly = choice;
                              _applyFilter();
                            }))
                ]),
              const SizedBox(height: 12),
              // KPI Statistics Grid
              ResponsiveGrid(
                desktopColumns: 3,
                tabletColumns: 3,
                mobileColumns: 2,
                spacing: 12,
                runSpacing: 12,
                children: [
                  AppStatCard(
                    title: 'Total Requests',
                    value:
                        '${_bookings.map((b) => _info(b)["requestId"]).toSet().length}',
                    icon: Icons.assignment_outlined,
                    color: AppColors.infoBlue,
                    subtitle:
                        _runOnly ? 'Karnataka demo' : 'All provider bookings',
                  ),
                  AppStatCard(
                    title: 'Pending Review',
                    value: '$pendingCount',
                    icon: Icons.pending_actions_rounded,
                    color: AppColors.warningAmber,
                    subtitle: 'Awaiting agent action',
                  ),
                  AppStatCard(
                      title: 'Available Vehicles',
                      value:
                          "${_fleet.where((v) => v['status'] == 'AVAILABLE' && v['idle'] == true && (v['reservations'] as List).isEmpty).length}",
                      icon: Icons.local_shipping_outlined,
                      color: AppColors.primaryGreen,
                      subtitle: 'Unreserved fleet'),
                  AppStatCard(
                      title: 'Available Drivers',
                      value:
                          "${_fleet.where((v) => v['ready'] == true).length}",
                      icon: Icons.badge_outlined,
                      color: AppColors.infoBlue,
                      subtitle: 'Verified and off trip'),
                  AppStatCard(
                      title: 'Transportation Revenue',
                      value: _money(_revenue),
                      icon: Icons.currency_rupee,
                      color: AppColors.successGreen,
                      subtitle: 'Completed services'),
                  AppStatCard(
                    title: 'Accepted & Queued',
                    value: '$acceptedCount',
                    icon: Icons.check_circle_outline_rounded,
                    color: AppColors.primaryGreen,
                    subtitle: 'Ready for truck pairing',
                  ),
                  AppStatCard(
                    title: 'Active Shipments',
                    value: '$activeCount',
                    icon: Icons.alt_route_rounded,
                    color: AppColors.secondaryGreen,
                    subtitle: '$assignedCount assigned before pickup',
                  ),
                  AppStatCard(
                    title: 'Completed Deliveries',
                    value: '$completedCount',
                    icon: Icons.task_alt_rounded,
                    color: AppColors.successGreen,
                    subtitle: 'Verified at destination',
                  ),
                  AppStatCard(
                    title: 'Rejected / Cancelled',
                    value: '$rejectedCount',
                    icon: Icons.cancel_outlined,
                    color: AppColors.errorRed,
                    subtitle: 'Declined or cancelled',
                  ),
                ],
              ),
              const SizedBox(height: AppDimensions.spacingLg),

              // Pending Requests Section
              SectionHeader(
                title: 'Incoming Transport Requests',
                subtitle:
                    '$pendingCount requests requiring evaluation & driver assignment',
                trailing: pendingCount > 0
                    ? Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: AppColors.warningLight,
                          borderRadius:
                              BorderRadius.circular(AppDimensions.radiusPill),
                          border: Border.all(
                              color: AppColors.warningAmber
                                  .withValues(alpha: 0.3)),
                        ),
                        child: Text(
                          '$pendingCount Pending',
                          style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 12,
                              color: AppColors.warningAmber),
                        ),
                      )
                    : null,
              ),
              const SizedBox(height: AppDimensions.spacingSm),

              if (pendingBookings.isEmpty)
                const AppEmptyState(
                  icon: Icons.done_all_rounded,
                  title: 'No Pending Requests',
                  message:
                      'No requests await review in this view. Select all provider bookings to check other loads.',
                )
              else
                ListView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: pendingBookings.length,
                  itemBuilder: (ctx, idx) => _buildBookingCard(
                      pendingBookings[idx],
                      showQuickActions: true),
                ),
            ],
          ),
        ),
      ),
    );
  }

  // --- TAB 2: DISPATCH CONSOLE ---

  Widget _buildDispatchConsoleTab(List<TransportBooking> acceptedBookings) {
    return RefreshIndicator(
      onRefresh: _loadData,
      color: AppColors.primaryGreen,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: MaxContentWidth(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SectionHeader(
                title: 'Ready for Dispatch',
                subtitle:
                    'Pair accepted bookings with verified drivers and available fleet trucks',
                trailing: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: AppColors.infoLight,
                    borderRadius:
                        BorderRadius.circular(AppDimensions.radiusPill),
                    border: Border.all(
                        color: AppColors.infoBlue.withValues(alpha: 0.3)),
                  ),
                  child: Text(
                    '${acceptedBookings.length} Queued',
                    style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 12,
                        color: AppColors.infoBlue),
                  ),
                ),
              ),
              const SizedBox(height: AppDimensions.spacingMd),
              if (acceptedBookings.isEmpty)
                const AppEmptyState(
                  icon: Icons.local_shipping_outlined,
                  title: 'No Bookings Queued for Dispatch',
                  message:
                      'When you accept an incoming freight request, it appears here ready to be assigned to a driver and vehicle.',
                )
              else
                ListView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: acceptedBookings.length,
                  itemBuilder: (ctx, idx) =>
                      _buildDispatchQueueCard(acceptedBookings[idx]),
                ),
            ],
          ),
        ),
      ),
    );
  }

  // --- TAB 3: ACTIVE SHIPMENTS & MONITORING ---

  Widget _buildActiveShipmentsTab(List<TransportBooking> activeShipments) {
    return RefreshIndicator(
      onRefresh: _loadData,
      color: AppColors.primaryGreen,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: MaxContentWidth(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SectionHeader(
                title: 'Active Shipments & Fleet Live Tracking',
                subtitle:
                    '${activeShipments.length} consignments currently dispatched or in transit across Karnataka',
                trailing: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: AppColors.successLight,
                    borderRadius:
                        BorderRadius.circular(AppDimensions.radiusPill),
                    border: Border.all(
                        color: AppColors.successGreen.withValues(alpha: 0.3)),
                  ),
                  child: Text(
                    "${activeShipments.where((b) => b.status == 'IN_TRANSIT').length} Live",
                    style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 12,
                        color: AppColors.successGreen),
                  ),
                ),
              ),
              const SizedBox(height: AppDimensions.spacingMd),
              if (activeShipments.isEmpty)
                const AppEmptyState(
                  icon: Icons.alt_route_rounded,
                  title: 'No Shipments In Transit',
                  message:
                      'Currently no vehicles are on the road. Dispatched transport bookings will appear here with live tracking telemetry.',
                )
              else
                ListView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: activeShipments.length,
                  itemBuilder: (ctx, idx) =>
                      _buildShipmentMonitoringCard(activeShipments[idx]),
                ),
            ],
          ),
        ),
      ),
    );
  }

  // --- TAB 4: ALL BOOKINGS DIRECTORY ---

  Widget _buildAllBookingsTab() {
    final filtered = _bookings.where((b) {
      final matchesStatus = _statusFilter == 'ALL' ||
          b.status.toUpperCase() == _statusFilter.toUpperCase();
      final matchesQuery = _searchQuery.isEmpty ||
          (b.requesterName ?? '').toLowerCase().contains(_searchQuery) ||
          (b.cropName ?? '').toLowerCase().contains(_searchQuery) ||
          b.origin.toLowerCase().contains(_searchQuery) ||
          b.destination.toLowerCase().contains(_searchQuery) ||
          [b.id, b.vehiclePlate, b.driverName, _info(b)['invoice']]
              .join(' ')
              .toLowerCase()
              .contains(_searchQuery);
      return matchesStatus && matchesQuery;
    }).toList();

    return RefreshIndicator(
      onRefresh: _loadData,
      color: AppColors.primaryGreen,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: MaxContentWidth(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Search & Filter Card
              Container(
                padding: const EdgeInsets.all(AppDimensions.spacingMd),
                decoration: BoxDecoration(
                  color: AppColors.surfaceWhite,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
                  border: Border.all(color: AppColors.borderLight),
                  boxShadow: AppShadows.cardShadow,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    TextField(
                      controller: _searchController,
                      decoration: InputDecoration(
                        hintText:
                            'Search by farmer, produce, route, or booking ID...',
                        prefixIcon: const Icon(Icons.search_rounded,
                            color: AppColors.primaryGreen),
                        suffixIcon: _searchQuery.isNotEmpty
                            ? IconButton(
                                icon: const Icon(Icons.clear_rounded),
                                onPressed: () => _searchController.clear(),
                              )
                            : null,
                      ),
                    ),
                    const SizedBox(height: 12),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: [
                          _buildFilterChip(
                              'ALL', 'All Bookings (${_bookings.length})'),
                          _buildFilterChip('PENDING', 'Pending'),
                          _buildFilterChip('CANCELLED', 'Cancelled'),
                          _buildFilterChip('ACCEPTED', 'Accepted'),
                          _buildFilterChip('ASSIGNED', 'Assigned'),
                          _buildFilterChip('IN_TRANSIT', 'In Transit'),
                          _buildFilterChip('DELIVERED', 'Delivered'),
                          _buildFilterChip('REJECTED', 'Rejected'),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppDimensions.spacingMd),

              SectionHeader(
                title: 'Booking Directory',
                subtitle:
                    'Showing ${filtered.length} of ${_bookings.length} transport bookings',
              ),
              const SizedBox(height: AppDimensions.spacingSm),

              if (filtered.isEmpty)
                const AppEmptyState(
                  icon: Icons.search_off_rounded,
                  title: 'No Matching Bookings',
                  message:
                      'No transport bookings matched your search query and status filter.',
                )
              else
                ListView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: filtered.length,
                  itemBuilder: (ctx, idx) =>
                      _buildBookingCard(filtered[idx], showQuickActions: false),
                ),
            ],
          ),
        ),
      ),
    );
  }

  // --- TAB 5: PUBLIC PRODUCE MARKETPLACE ---

  Widget _buildPublicProduceTab() {
    return RefreshIndicator(
      onRefresh: _loadData,
      color: AppColors.primaryGreen,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: MaxContentWidth(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SectionHeader(
                title: 'Karnataka Produce Exchange',
                subtitle:
                    '${_crops.length} farmer produce batches listed across agricultural clusters',
                trailing: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: AppColors.accentSage,
                    borderRadius:
                        BorderRadius.circular(AppDimensions.radiusPill),
                    border: Border.all(
                        color: AppColors.primaryGreen.withValues(alpha: 0.3)),
                  ),
                  child: Text(
                    '${_crops.length} Listed',
                    style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 12,
                        color: AppColors.primaryGreen),
                  ),
                ),
              ),
              const SizedBox(height: AppDimensions.spacingMd),
              if (_crops.isEmpty)
                const AppEmptyState(
                  icon: Icons.eco_outlined,
                  title: 'No Produce Listings',
                  message:
                      'No farmer produce listings are currently registered in the database.',
                )
              else
                ListView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: _crops.length,
                  itemBuilder: (ctx, idx) => _buildProduceCard(_crops[idx]),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildProduceCard(CropListing c) {
    return Container(
      margin: const EdgeInsets.only(bottom: AppDimensions.spacingSm),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            CircleAvatar(
              radius: 20,
              backgroundColor: AppColors.lightGreen,
              child: const Icon(Icons.eco_rounded,
                  color: AppColors.primaryGreen, size: 22),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          c.cropType,
                          style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 15,
                              color: AppColors.textDark),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      StatusBadge(
                          status: c.status, size: StatusBadgeSize.small),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Farmer: ${c.farmerName ?? c.farmerId} • ${c.location}',
                    style: const TextStyle(
                        fontSize: 12, color: AppColors.textBody),
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Quantity: ${c.quantityKg.toStringAsFixed(0)} ${c.unit} • Asking Price: ₹${c.askingPricePerKg.toStringAsFixed(c.askingPricePerKg % 1 == 0 ? 0 : 2)}/${c.unit}',
                    style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppColors.primaryGreen),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFilterChip(String statusKey, String label) {
    final isSelected = _statusFilter.toUpperCase() == statusKey.toUpperCase();
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: FilterChip(
        label: Text(label),
        selected: isSelected,
        selectedColor: AppColors.primaryGreen.withValues(alpha: 0.15),
        checkmarkColor: AppColors.primaryGreen,
        labelStyle: TextStyle(
          color: isSelected ? AppColors.primaryGreen : AppColors.textBody,
          fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
          fontSize: 12,
        ),
        backgroundColor: AppColors.backgroundLight,
        side: BorderSide(
            color: isSelected ? AppColors.primaryGreen : AppColors.borderLight),
        onSelected: (_) => setState(() => _statusFilter = statusKey),
      ),
    );
  }

  // --- COMPONENT CARDS ---

  Widget _buildWelcomeCard(User? user, int pendingCount) {
    return Container(
      padding: const EdgeInsets.all(AppDimensions.spacingLg),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [AppColors.primaryGreen, AppColors.secondaryGreen],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 16,
        runSpacing: 12,
        children: [
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircleAvatar(
                radius: 26,
                backgroundColor: Colors.white.withValues(alpha: 0.2),
                child: const Icon(Icons.hub_rounded,
                    color: Colors.white, size: 28),
              ),
              const SizedBox(width: 14),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    user?.fullName ?? 'Priya Sharma',
                    style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                        color: Colors.white),
                  ),
                  const SizedBox(height: 3),
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(4),
                        ),
                        child: const Text(
                          'LOGISTICS AGENT',
                          style: TextStyle(
                              color: Colors.white,
                              fontSize: 10,
                              fontWeight: FontWeight.bold),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        user?.phone ?? '+919000000003',
                        style: const TextStyle(
                            color: Colors.white70, fontSize: 12),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
              border: Border.all(color: Colors.white24),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.notifications_active_rounded,
                    color: Colors.amberAccent, size: 18),
                const SizedBox(width: 8),
                Text(
                  pendingCount > 0
                      ? '$pendingCount pending evaluation'
                      : 'All clear! No pending tasks',
                  style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.bold,
                      fontSize: 12),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBookingCard(TransportBooking b,
      {required bool showQuickActions}) {
    final canAcceptOrReject = _providerOperationsEnabled &&
        (b.status == 'REQUESTED' || b.status == 'PENDING');
    final isAccepted = _providerOperationsEnabled && b.status == 'ACCEPTED';

    return Container(
      margin: const EdgeInsets.only(bottom: AppDimensions.spacingSm),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
        child: InkWell(
          borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
          onTap: () => _showBookingDetails(b),
          child: Padding(
            padding: const EdgeInsets.all(AppDimensions.spacingMd),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Top row: Requester & Status
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Row(
                        children: [
                          const Icon(Icons.person_pin_rounded,
                              color: AppColors.primaryGreen, size: 18),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              b.requesterName ?? b.requesterId,
                              style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 15,
                                  color: AppColors.textDark),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ),
                    ),
                    StatusBadge(status: b.status, size: StatusBadgeSize.small),
                  ],
                ),
                const SizedBox(height: 8),

                // Route indicator
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Expanded(
                      child: Text(
                        b.origin,
                        style: const TextStyle(
                            fontWeight: FontWeight.w600,
                            fontSize: 13,
                            color: AppColors.textDark),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 6),
                      child: Icon(Icons.arrow_forward_rounded,
                          size: 14, color: AppColors.primaryGreen),
                    ),
                    Expanded(
                      child: Text(
                        b.destination,
                        style: const TextStyle(
                            fontWeight: FontWeight.w600,
                            fontSize: 13,
                            color: AppColors.textDark),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),

                // Cargo & Tariff
                Wrap(
                  spacing: 16,
                  runSpacing: 4,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.eco_rounded,
                            size: 14, color: AppColors.primaryGreen),
                        const SizedBox(width: 4),
                        Text(
                          '${b.cropName ?? "Produce"} • ${b.totalWeightKg.toStringAsFixed(0)} kg',
                          style: const TextStyle(
                              fontSize: 12, color: AppColors.textBody),
                        ),
                      ],
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.local_shipping_outlined,
                            size: 14, color: AppColors.textMuted),
                        const SizedBox(width: 4),
                        Text(
                          b.vehicleTypeRequired,
                          style: const TextStyle(
                              fontSize: 12, color: AppColors.textMuted),
                        ),
                      ],
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.currency_rupee,
                            size: 14, color: AppColors.primaryGreen),
                        Text(
                          '₹${b.estimatedCost.toStringAsFixed(0)}',
                          style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.bold,
                              color: AppColors.primaryGreen),
                        ),
                      ],
                    ),
                  ],
                ),

                if (b.targetDeliveryDate != null)
                  Text('Delivery \u00b7 ${_date(b.targetDeliveryDate)}',
                      style: const TextStyle(color: AppColors.textBody)),
                if (b.status == 'PENDING' &&
                    _rows(_info(b)['options']).isNotEmpty)
                  Text(
                      "Recommended \u00b7 ${_rows(_info(b)['options']).first['licensePlate']} \u00b7 ${_rows(_info(b)['options']).first['driverName']}",
                      style: const TextStyle(
                          color: AppColors.primaryGreen,
                          fontWeight: FontWeight.w600)),
                // Assigned info if present
                if (b.driverName != null) ...[
                  const SizedBox(height: 8),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: AppColors.infoLight,
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      'Assigned: ${b.driverName} • ${bVehicleDisplay(b)}',
                      style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: AppColors.infoBlue),
                    ),
                  ),
                ],

                // Action buttons row if quick actions enabled
                if (showQuickActions || canAcceptOrReject || isAccepted) ...[
                  const Divider(height: 20),
                  Wrap(
                    alignment: WrapAlignment.end,
                    children: [
                      OutlinedButton(
                        onPressed: () => _showBookingDetails(b),
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 8),
                        ),
                        child: const Text('View Details'),
                      ),
                      if (canAcceptOrReject) ...[
                        const SizedBox(width: 8),
                        OutlinedButton(
                          onPressed: () => _showRejectDialog(b),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppColors.errorRed,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 12, vertical: 8),
                          ),
                          child: const Text('Reject'),
                        ),
                        const SizedBox(width: 8),
                        ElevatedButton.icon(
                          onPressed: () => _acceptBooking(b),
                          icon: const Icon(Icons.check_rounded, size: 16),
                          label: const Text('Accept'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppColors.primaryGreen,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 14, vertical: 8),
                          ),
                        ),
                      ] else if (isAccepted) ...[
                        const SizedBox(width: 8),
                        ElevatedButton.icon(
                          onPressed: () => _showDispatchDialog(b),
                          icon: const Icon(Icons.local_shipping_rounded,
                              size: 16),
                          label: const Text('Dispatch Driver'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppColors.primaryGreen,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 14, vertical: 8),
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildDispatchQueueCard(TransportBooking b) {
    return Container(
      margin: const EdgeInsets.only(bottom: AppDimensions.spacingSm),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
        border: Border.all(color: AppColors.infoBlue.withValues(alpha: 0.3)),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    'Booking: #${b.id.substring(0, b.id.length > 8 ? 8 : b.id.length)}',
                    style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 15,
                        color: AppColors.textDark),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                StatusBadge(status: b.status, size: StatusBadgeSize.small),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'Requester: ${b.requesterName ?? b.requesterId} • Produce: ${b.cropName ?? "Produce"}',
              style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppColors.textBody),
            ),
            const SizedBox(height: 4),
            Text('Route: ${b.origin} ➔ ${b.destination}',
                style:
                    const TextStyle(fontSize: 12, color: AppColors.textMuted)),
            Text(
                'Cargo Weight: ${b.totalWeightKg.toStringAsFixed(0)} kg • Required: ${b.vehicleTypeRequired}',
                style:
                    const TextStyle(fontSize: 12, color: AppColors.textMuted)),
            const Divider(height: 20),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 10,
              runSpacing: 8,
              children: [
                Text(
                  'Tariff: ₹${b.estimatedCost.toStringAsFixed(0)}',
                  style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 14,
                      color: AppColors.primaryGreen),
                ),
                ElevatedButton.icon(
                  onPressed: () => _showDispatchDialog(b),
                  icon: const Icon(Icons.send_rounded, size: 16),
                  label: const Text('Pair Driver & Vehicle'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.primaryGreen,
                    padding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildShipmentMonitoringCard(TransportBooking b) {
    final row = _info(b);
    final tripId = row['tripId'] as String;
    final history = _rows(row['history']);
    final point = history.where((e) => e['place'] != null).firstOrNull;
    return Container(
      margin: const EdgeInsets.only(bottom: AppDimensions.spacingSm),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Top: Ref & Status
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    const Icon(Icons.local_shipping_rounded,
                        color: AppColors.primaryGreen, size: 20),
                    const SizedBox(width: 8),
                    Text(
                      'Trip #${tripId.substring(0, tripId.length > 8 ? 8 : tripId.length)}',
                      style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 15,
                          color: AppColors.textDark),
                    ),
                  ],
                ),
                StatusBadge(status: b.status, size: StatusBadgeSize.small),
              ],
            ),
            const SizedBox(height: 10),

            // Route
            Row(
              children: [
                Expanded(
                  child: Text(b.origin,
                      style: const TextStyle(
                          fontWeight: FontWeight.w600, fontSize: 13),
                      overflow: TextOverflow.ellipsis),
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 6),
                  child: Icon(Icons.arrow_forward_rounded,
                      size: 14, color: AppColors.primaryGreen),
                ),
                Expanded(
                  child: Text(b.destination,
                      style: const TextStyle(
                          fontWeight: FontWeight.w600, fontSize: 13),
                      overflow: TextOverflow.ellipsis),
                ),
              ],
            ),
            const SizedBox(height: 10),

            // Driver & Vehicle details box
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppColors.backgroundLight,
                borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
                border: Border.all(color: AppColors.borderLight),
              ),
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 18,
                    backgroundColor:
                        AppColors.primaryGreen.withValues(alpha: 0.1),
                    child: const Icon(Icons.person,
                        color: AppColors.primaryGreen, size: 20),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          b.driverName ?? 'Assigned Driver',
                          style: const TextStyle(
                              fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceWhite,
                      borderRadius: BorderRadius.circular(4),
                      border: Border.all(color: AppColors.borderLight),
                    ),
                    child: Text(
                      b.vehiclePlate ?? 'N/A',
                      style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 11,
                          color: AppColors.textDark),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // Progress indicator & Action
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 10,
              runSpacing: 8,
              children: [
                Text(
                  'Cargo: ${b.cropName ?? "Produce"} (${b.totalWeightKg.toStringAsFixed(0)} kg)',
                  style:
                      const TextStyle(fontSize: 12, color: AppColors.textBody),
                ),
                Text("ETA \u00b7 ${_date(row['eta'])}"),
                Text(
                    "${row['stage']} \u00b7 ${point?['place'] ?? 'Awaiting location'}"),
                if (history.isNotEmpty && history.first['type'] == 'EXCEPTION')
                  Text(history.first['notes'] ?? 'Incident',
                      style: const TextStyle(color: AppColors.errorRed)),
                TextButton(
                    onPressed: () => _incident(b, true),
                    child: const Text('Delay')),
                TextButton(
                    onPressed: () => _incident(b, false),
                    child: const Text('Breakdown')),
                TextButton(
                    onPressed: () => _showDispatchDialog(b),
                    child: const Text('Reassign')),
                ElevatedButton.icon(
                  onPressed: () => _history(b),
                  icon: const Icon(Icons.gps_fixed_rounded, size: 16),
                  label: Text(b.status == 'ASSIGNED'
                      ? 'Assignment history'
                      : 'Live Tracking'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.primaryGreen,
                    padding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
