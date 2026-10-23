import 'package:flutter/material.dart';
import '../../core/auth_service.dart';
import '../../core/constants.dart';
import '../../core/theme.dart';
import '../../models/booking.dart';
import '../../models/invoice.dart';
import '../../models/transport_request.dart';
import '../../services/booking_service.dart';
import '../../services/invoice_service.dart';
import '../../services/transport_request_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';
import '../farmer/booking_details_screen.dart';
import '../farmer/create_transport_request_screen.dart';
import '../farmer/request_details_screen.dart';
import '../farmer/trip_tracking_screen.dart';
import '../invoice/invoice_detail_screen.dart';

class AgentDashboard extends StatefulWidget {
  const AgentDashboard({super.key});

  @override
  State<AgentDashboard> createState() => _AgentDashboardState();
}

class _AgentDashboardState extends State<AgentDashboard> {
  int _selectedTab = 0;
  String _agentName = '';
  String _agentEmail = '';
  bool _loading = true;
  String? _error;

  List<TransportRequest> _requests = [];
  List<Booking> _bookings = [];
  List<Invoice> _invoices = [];

  @override
  void initState() {
    super.initState();
    _loadAllData();
  }

  Future<void> _loadAllData() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    final name = await AuthService.getFullName() ?? 'Agent';
    final email = await AuthService.getUserEmail() ?? '';

    try {
      final futures = await Future.wait([
        TransportRequestService.getMyRequests(page: 1),
        BookingService.listBookings(page: 1),
        InvoiceService.listInvoices(page: 1),
      ]);

      if (!mounted) return;

      final reqResult = futures[0];
      final bookResult = futures[1];
      final invResult = futures[2];

      List<TransportRequest> parsedRequests = [];
      if (reqResult['ok'] == true) {
        final data = reqResult['data'] as Map<String, dynamic>?;
        final list =
            (data?['data'] ?? data?['requests'] ?? []) as List<dynamic>;
        parsedRequests = list
            .map((e) => TransportRequest.fromJson(e as Map<String, dynamic>))
            .toList();
      }

      List<Booking> parsedBookings = [];
      if (bookResult['ok'] == true) {
        parsedBookings = BookingService.parseList(bookResult);
      }

      List<Invoice> parsedInvoices = [];
      if (invResult['ok'] == true) {
        parsedInvoices = InvoiceService.parseList(invResult);
      }

      setState(() {
        _agentName = name;
        _agentEmail = email;
        _requests = parsedRequests;
        _bookings = parsedBookings;
        _invoices = parsedInvoices;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _agentName = name;
        _agentEmail = email;
        _loading = false;
        _error = 'Failed to load agent data: ${e.toString()}';
      });
    }
  }

  Future<void> _logout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sign Out'),
        content:
            const Text('Are you sure you want to sign out of your account?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.error),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sign Out'),
          ),
        ],
      ),
    );

    if (confirmed == true && mounted) {
      await AuthService.logout();
      if (!mounted) return;
      Navigator.pushReplacementNamed(context, AppRoutes.login);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        backgroundColor: AppTheme.surface,
        elevation: 0,
        titleSpacing: 16,
        title: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: Colors.purple.shade50,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(Icons.hub_outlined,
                  color: Colors.purple.shade700, size: 22),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _agentName.isNotEmpty ? _agentName : 'Agent Portal',
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.textPrimary,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: Colors.purple.shade50,
                          borderRadius: BorderRadius.circular(4),
                        ),
                        child: Text(
                          'AGENT / AGGREGATOR',
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.bold,
                            color: Colors.purple.shade700,
                          ),
                        ),
                      ),
                      if (_agentEmail.isNotEmpty) ...[
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            _agentEmail,
                            style: const TextStyle(
                                fontSize: 11, color: AppTheme.textSecondary),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: AppTheme.textSecondary),
            tooltip: 'Refresh',
            onPressed: _loadAllData,
          ),
          IconButton(
            icon: const Icon(Icons.logout, color: AppTheme.textSecondary),
            tooltip: 'Sign Out',
            onPressed: _logout,
          ),
        ],
      ),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(color: AppTheme.primary))
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.error_outline,
                            color: AppTheme.error, size: 48),
                        const SizedBox(height: 12),
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 16),
                        ElevatedButton(
                          onPressed: _loadAllData,
                          child: const Text('Retry'),
                        ),
                      ],
                    ),
                  ),
                )
              : RefreshIndicator(
                  color: AppTheme.primary,
                  onRefresh: _loadAllData,
                  child: IndexedStack(
                    index: _selectedTab,
                    children: [
                      _buildOverviewTab(),
                      _buildConsignmentsTab(),
                      _buildShipmentsTab(),
                      _buildInvoicesTab(),
                      _buildBusinessRulesTab(),
                    ],
                  ),
                ),
      floatingActionButton: _selectedTab == 0 || _selectedTab == 1
          ? FloatingActionButton.extended(
              backgroundColor: Colors.purple.shade700,
              foregroundColor: Colors.white,
              icon: const Icon(Icons.playlist_add),
              label: const Text('New Consignment'),
              onPressed: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                      builder: (_) => const CreateTransportRequestScreen()),
                ).then((_) => _loadAllData());
              },
            )
          : null,
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _selectedTab,
        onTap: (index) => setState(() => _selectedTab = index),
        selectedItemColor: Colors.purple.shade700,
        unselectedItemColor: AppTheme.textSecondary,
        type: BottomNavigationBarType.fixed,
        items: const [
          BottomNavigationBarItem(
            icon: Icon(Icons.dashboard_outlined),
            activeIcon: Icon(Icons.dashboard),
            label: 'Overview',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.list_alt_outlined),
            activeIcon: Icon(Icons.list_alt),
            label: 'Consignments',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.local_shipping_outlined),
            activeIcon: Icon(Icons.local_shipping),
            label: 'Shipments',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.receipt_long_outlined),
            activeIcon: Icon(Icons.receipt_long),
            label: 'Invoices',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.info_outline),
            activeIcon: Icon(Icons.info),
            label: 'Platform Info',
          ),
        ],
      ),
    );
  }

  // ── Tab 0: Overview ─────────────────────────────────────────────────────────

  Widget _buildOverviewTab() {
    final activeConsignments = _requests
        .where((r) => r.status == 'OPEN' || r.status == 'MATCHED')
        .length;
    final confirmedBookings =
        _bookings.where((b) => b.status == 'CONFIRMED').length;
    final inTransitShipments = _bookings
        .where((b) => b.tripId != null && b.status != 'COMPLETED')
        .length;
    final pendingInvoices = _invoices.where((i) => i.status == 'ISSUED').length;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // Aggregator Banner
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [Colors.purple.shade700, Colors.deepPurple.shade900],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Row(
                children: [
                  Icon(Icons.hub, color: Colors.white, size: 24),
                  SizedBox(width: 8),
                  Text(
                    'Produce Aggregation & Dispatch',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              const Text(
                'Consolidate smallholder harvests, request full truckload commercial freight, and track transit dispatch.',
                style:
                    TextStyle(fontSize: 13, color: Colors.white70, height: 1.4),
              ),
              const SizedBox(height: 14),
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: Colors.purple.shade700,
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8)),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                ),
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Aggregate Consignment',
                    style: TextStyle(fontWeight: FontWeight.w600)),
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                        builder: (_) => const CreateTransportRequestScreen()),
                  ).then((_) => _loadAllData());
                },
              ),
            ],
          ),
        ),

        const SizedBox(height: 18),

        // 4 KPI Cards
        Row(
          children: [
            Expanded(
              child: _buildMetricTile(
                'Consignments',
                activeConsignments.toString(),
                Icons.inventory_2_outlined,
                Colors.purple.shade700,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildMetricTile(
                'Booked Carriers',
                confirmedBookings.toString(),
                Icons.check_circle_outline,
                AppTheme.primary,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: _buildMetricTile(
                'In Transit',
                inTransitShipments.toString(),
                Icons.local_shipping_outlined,
                Colors.blue.shade700,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildMetricTile(
                'Pending Invoices',
                pendingInvoices.toString(),
                Icons.receipt_outlined,
                pendingInvoices > 0 ? AppTheme.error : AppTheme.success,
              ),
            ),
          ],
        ),

        const SizedBox(height: 24),

        // Active Consignments Section
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'Recent Aggregated Consignments',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: AppTheme.textPrimary,
              ),
            ),
            TextButton(
              onPressed: () => setState(() => _selectedTab = 1),
              child: const Text('View All'),
            ),
          ],
        ),
        if (_requests.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 20),
            child: EmptyState(
              icon: Icons.assignment_outlined,
              title: 'No consignments aggregated',
              subtitle:
                  'Create your first consolidated transport request to receive quotes from fleet operators.',
            ),
          )
        else
          ..._requests.take(3).map((r) => _buildRequestCard(r)),

        const SizedBox(height: 20),

        // Confirmed Carrier Bookings Section
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'Carrier Bookings',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: AppTheme.textPrimary,
              ),
            ),
            TextButton(
              onPressed: () => setState(() => _selectedTab = 2),
              child: const Text('View All'),
            ),
          ],
        ),
        if (_bookings.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 20),
            child: EmptyState(
              icon: Icons.local_shipping_outlined,
              title: 'No carrier bookings',
              subtitle:
                  'Accept carrier bids on your aggregated consignments to establish confirmed bookings.',
            ),
          )
        else
          ..._bookings.take(3).map((b) => _buildBookingCard(b)),
      ],
    );
  }

  Widget _buildMetricTile(
      String title, String value, IconData icon, Color color) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.grey.shade200),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, color: color, size: 22),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  value,
                  style: const TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.textSecondary,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ── Tab 1: Consignments ─────────────────────────────────────────────────────

  Widget _buildConsignmentsTab() {
    if (_requests.isEmpty) {
      return const EmptyState(
        icon: Icons.list_alt_outlined,
        title: 'No consignments found',
        subtitle:
            'You have not created any consignment transport requests yet.',
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _requests.length,
      itemBuilder: (ctx, i) => _buildRequestCard(_requests[i]),
    );
  }

  Widget _buildRequestCard(TransportRequest r) {
    final pickup = r.pickupLocation.city ?? r.pickupLocation.address;
    final dest = r.destination.city ?? r.destination.address;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      elevation: 0,
      color: AppTheme.surface,
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => RequestDetailsScreen(requestId: r.id),
            ),
          ).then((_) => _loadAllData());
        },
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.eco, size: 18, color: AppTheme.primary),
                      const SizedBox(width: 8),
                      Text(
                        r.cropName ?? 'Consolidated Consignment',
                        style: const TextStyle(
                            fontWeight: FontWeight.bold, fontSize: 15),
                      ),
                    ],
                  ),
                  StatusBadge(r.status),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                'Cargo Volume: ${r.quantityTonnes} ${r.unit}',
                style: const TextStyle(
                    fontSize: 13,
                    color: AppTheme.textPrimary,
                    fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 4),
              Text(
                '$pickup → $dest',
                style: const TextStyle(
                    fontSize: 12, color: AppTheme.textSecondary),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ── Tab 2: Shipments ────────────────────────────────────────────────────────

  Widget _buildShipmentsTab() {
    if (_bookings.isEmpty) {
      return const EmptyState(
        icon: Icons.local_shipping_outlined,
        title: 'No active shipments',
        subtitle:
            'Accepted quotations and confirmed vehicle bookings will appear here.',
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _bookings.length,
      itemBuilder: (ctx, i) => _buildBookingCard(_bookings[i]),
    );
  }

  Widget _buildBookingCard(Booking b) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      elevation: 0,
      color: AppTheme.surface,
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => BookingDetailsScreen(bookingId: b.id),
            ),
          ).then((_) => _loadAllData());
        },
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      Icon(Icons.bookmark_outline,
                          size: 18, color: Colors.purple.shade700),
                      const SizedBox(width: 6),
                      Text(
                        'Booking #${b.id.length > 8 ? b.id.substring(0, 8) : b.id}',
                        style: const TextStyle(
                            fontWeight: FontWeight.bold, fontSize: 14),
                      ),
                    ],
                  ),
                  StatusBadge(b.status),
                ],
              ),
              const Divider(height: 20),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Estimated Carrier Rate',
                          style: TextStyle(
                              fontSize: 11, color: AppTheme.textSecondary)),
                      Text(
                        b.estimatedCost != null
                            ? '₹${b.estimatedCost!.toStringAsFixed(2)}'
                            : 'TBD',
                        style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: Colors.purple.shade700),
                      ),
                    ],
                  ),
                  if (b.tripId != null && b.tripId!.isNotEmpty)
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.purple.shade700,
                        side: BorderSide(color: Colors.purple.shade700),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8)),
                      ),
                      icon: const Icon(Icons.navigation_outlined, size: 16),
                      label: const Text('Track Live'),
                      onPressed: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) =>
                                TripTrackingScreen(tripId: b.tripId!),
                          ),
                        );
                      },
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ── Tab 3: Invoices ─────────────────────────────────────────────────────────

  Widget _buildInvoicesTab() {
    if (_invoices.isEmpty) {
      return const EmptyState(
        icon: Icons.receipt_long_outlined,
        title: 'No invoices found',
        subtitle:
            'Invoices issued by logistics providers for your aggregated shipments will appear here.',
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _invoices.length,
      itemBuilder: (ctx, i) {
        final inv = _invoices[i];
        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          elevation: 0,
          color: AppTheme.surface,
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => InvoiceDetailScreen(invoiceId: inv.id),
                ),
              ).then((_) => _loadAllData());
            },
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.receipt_outlined,
                              size: 18, color: Colors.purple.shade700),
                          const SizedBox(width: 8),
                          Text(
                            inv.invoiceNumber,
                            style: const TextStyle(
                                fontWeight: FontWeight.bold, fontSize: 14),
                          ),
                        ],
                      ),
                      StatusBadge(inv.status),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Total Billed',
                              style: TextStyle(
                                  fontSize: 11, color: AppTheme.textSecondary)),
                          Text(
                            '₹${inv.totalAmount.toStringAsFixed(2)}',
                            style: const TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                                color: AppTheme.textPrimary),
                          ),
                        ],
                      ),
                      if (inv.dueDate != null)
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            const Text('Due Date',
                                style: TextStyle(
                                    fontSize: 11,
                                    color: AppTheme.textSecondary)),
                            Text(
                              DateTime.tryParse(inv.dueDate!)
                                      ?.toLocal()
                                      .toString()
                                      .split(' ')
                                      .first ??
                                  inv.dueDate!,
                              style: const TextStyle(
                                  fontSize: 13, color: AppTheme.textPrimary),
                            ),
                          ],
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  // ── Tab 4: Platform Info & Business Rules Notice ────────────────────────────

  Widget _buildBusinessRulesTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: AppTheme.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: Colors.purple.shade200),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Colors.purple.shade50,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(Icons.account_balance,
                        color: Colors.purple.shade700, size: 24),
                  ),
                  const SizedBox(width: 14),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Agent & Aggregator Governance',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: AppTheme.textPrimary,
                          ),
                        ),
                        Text(
                          'Business rules & architecture roadmap',
                          style: TextStyle(
                              fontSize: 12, color: AppTheme.textSecondary),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              _buildRuleRow(
                Icons.check_circle,
                AppTheme.success,
                'Consignment Aggregation (Active)',
                'Agents can consolidate agricultural produce and create full-truckload transport requests in PostgreSQL, receiving bids from verified logistics providers.',
              ),
              const SizedBox(height: 14),
              _buildRuleRow(
                Icons.check_circle,
                AppTheme.success,
                'Carrier Bidding & Booking (Active)',
                'Quotation acceptance and confirmed carrier bookings are fully enabled and isolated to the authenticated agent.',
              ),
              const SizedBox(height: 14),
              _buildRuleRow(
                Icons.schedule,
                Colors.amber.shade800,
                'Direct Farmer Linking (Roadmap)',
                'Direct farmer-to-agent association will be activated upon rollout of the upcoming multi-tenant agent registry schema.',
              ),
              const SizedBox(height: 14),
              _buildRuleRow(
                Icons.schedule,
                Colors.amber.shade800,
                'Automated Commission & Brokerage (Roadmap)',
                'Automated commission splitting and brokerage settlement depend on platform commission schedules and will be activated once business rules and schema are approved.',
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildRuleRow(
      IconData icon, Color color, String title, String description) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: color, size: 20),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary),
              ),
              const SizedBox(height: 4),
              Text(
                description,
                style: const TextStyle(
                    fontSize: 12, color: AppTheme.textSecondary, height: 1.4),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
