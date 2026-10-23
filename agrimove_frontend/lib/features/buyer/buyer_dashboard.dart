import 'package:flutter/material.dart';
import '../../core/auth_service.dart';
import '../../core/constants.dart';
import '../../core/theme.dart';
import '../../models/booking.dart';
import '../../models/crop.dart';
import '../../models/invoice.dart';
import '../../models/transport_request.dart';
import '../../services/booking_service.dart';
import '../../services/crop_service.dart';
import '../../services/invoice_service.dart';
import '../../services/transport_request_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';
import '../farmer/booking_details_screen.dart';
import '../farmer/create_transport_request_screen.dart';
import '../farmer/request_details_screen.dart';
import '../farmer/trip_tracking_screen.dart';
import '../invoice/invoice_detail_screen.dart';

class BuyerDashboard extends StatefulWidget {
  const BuyerDashboard({super.key});

  @override
  State<BuyerDashboard> createState() => _BuyerDashboardState();
}

class _BuyerDashboardState extends State<BuyerDashboard> {
  int _selectedTab = 0;
  String _buyerName = '';
  String _buyerEmail = '';
  bool _loading = true;
  String? _error;

  List<Crop> _crops = [];
  List<TransportRequest> _requests = [];
  List<Booking> _bookings = [];
  List<Invoice> _invoices = [];

  String _searchQuery = '';
  String _selectedCategory = 'ALL';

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

    final name = await AuthService.getFullName() ?? 'Buyer';
    final email = await AuthService.getUserEmail() ?? '';

    try {
      final futures = await Future.wait([
        CropService.getCrops(),
        TransportRequestService.getMyRequests(page: 1),
        BookingService.listBookings(page: 1),
        InvoiceService.listInvoices(page: 1),
      ]);

      if (!mounted) return;

      final cropResult = futures[0] as CropResult;
      final reqResult = futures[1] as Map<String, dynamic>;
      final bookResult = futures[2] as Map<String, dynamic>;
      final invResult = futures[3] as Map<String, dynamic>;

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
        _buyerName = name;
        _buyerEmail = email;
        _crops = cropResult.crops;
        _requests = parsedRequests;
        _bookings = parsedBookings;
        _invoices = parsedInvoices;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _buyerName = name;
        _buyerEmail = email;
        _loading = false;
        _error = 'Failed to load buyer data: ${e.toString()}';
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

  void _showCropDetails(Crop crop) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        padding: const EdgeInsets.all(24),
        decoration: const BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                margin: const EdgeInsets.only(bottom: 20),
                decoration: BoxDecoration(
                  color: Colors.grey.shade300,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppTheme.primaryLight,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child:
                      const Icon(Icons.eco, color: AppTheme.primary, size: 28),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        crop.name,
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.bold,
                          color: AppTheme.textPrimary,
                        ),
                      ),
                      Text(
                        crop.category,
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 20),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                _buildInfoChip(
                  Icons.timer_outlined,
                  'Perishability: ${crop.perishabilityLevel}',
                  _getPerishabilityColor(crop.perishabilityLevel),
                ),
                if (crop.requiresRefrigeration)
                  _buildInfoChip(
                    Icons.ac_unit,
                    'Refrigerated Transport Required',
                    Colors.blue.shade700,
                  ),
              ],
            ),
            const SizedBox(height: 16),
            const Text(
              'Specifications & Handling',
              style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 6),
            Text(
              crop.requiresRefrigeration
                  ? 'Cold chain storage and active temperature control are recommended during transit to preserve shelf stability.'
                  : 'Standard commercial transport is suitable for this crop variety under ambient temperatures.',
              style: const TextStyle(
                  fontSize: 13, color: AppTheme.textSecondary, height: 1.4),
            ),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              height: 48,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.primary,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12)),
                ),
                icon: const Icon(Icons.local_shipping_outlined),
                label: const Text(
                  'Request Transport for this Crop',
                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
                ),
                onPressed: () {
                  Navigator.pop(ctx);
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) =>
                          CreateTransportRequestScreen(initialCrop: crop),
                    ),
                  ).then((_) => _loadAllData());
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Color _getPerishabilityColor(String level) {
    switch (level.toUpperCase()) {
      case 'CRITICAL':
        return AppTheme.error;
      case 'HIGH':
        return Colors.orange.shade700;
      case 'MEDIUM':
        return Colors.amber.shade800;
      case 'LOW':
      default:
        return AppTheme.success;
    }
  }

  Widget _buildInfoChip(IconData icon, String label, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: color),
          const SizedBox(width: 6),
          Text(
            label,
            style: TextStyle(
                fontSize: 12, fontWeight: FontWeight.w600, color: color),
          ),
        ],
      ),
    );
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
                color: AppTheme.primaryLight,
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(Icons.shopping_bag_outlined,
                  color: AppTheme.primary, size: 22),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _buyerName.isNotEmpty ? _buyerName : 'Buyer Portal',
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
                          color: Colors.blue.shade50,
                          borderRadius: BorderRadius.circular(4),
                        ),
                        child: Text(
                          'BUYER',
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.bold,
                            color: Colors.blue.shade700,
                          ),
                        ),
                      ),
                      if (_buyerEmail.isNotEmpty) ...[
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            _buyerEmail,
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
                      _buildProduceCatalogTab(),
                      _buildOrdersTab(),
                      _buildInvoicesTab(),
                    ],
                  ),
                ),
      floatingActionButton: _selectedTab == 0 || _selectedTab == 1
          ? FloatingActionButton.extended(
              backgroundColor: AppTheme.primary,
              foregroundColor: Colors.white,
              icon: const Icon(Icons.add),
              label: const Text('New Request'),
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
        selectedItemColor: AppTheme.primary,
        unselectedItemColor: AppTheme.textSecondary,
        type: BottomNavigationBarType.fixed,
        items: const [
          BottomNavigationBarItem(
            icon: Icon(Icons.dashboard_outlined),
            activeIcon: Icon(Icons.dashboard),
            label: 'Overview',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.eco_outlined),
            activeIcon: Icon(Icons.eco),
            label: 'Catalogue',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.local_shipping_outlined),
            activeIcon: Icon(Icons.local_shipping),
            label: 'Orders',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.receipt_long_outlined),
            activeIcon: Icon(Icons.receipt_long),
            label: 'Invoices',
          ),
        ],
      ),
    );
  }

  // ── Tab 0: Overview ─────────────────────────────────────────────────────────

  Widget _buildOverviewTab() {
    final activeOrders = _bookings.where((b) => b.status == 'CONFIRMED').length;
    final openRequests = _requests
        .where((r) => r.status == 'OPEN' || r.status == 'MATCHED')
        .length;
    final deliveredShipments =
        _requests.where((r) => r.status == 'DELIVERED').length;
    final pendingInvoices = _invoices.where((i) => i.status == 'ISSUED').length;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // Sourcing summary banner
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [AppTheme.primary, Colors.green.shade700],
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
                  Icon(Icons.storefront, color: Colors.white, size: 24),
                  SizedBox(width: 8),
                  Text(
                    'Direct Produce Sourcing',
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
                'Explore crops, verify shelf conditions, and dispatch verified farm-to-warehouse commercial freight.',
                style:
                    TextStyle(fontSize: 13, color: Colors.white70, height: 1.4),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: AppTheme.primary,
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8)),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 8),
                    ),
                    onPressed: () => setState(() => _selectedTab = 1),
                    child: const Text('Browse Produce',
                        style: TextStyle(fontWeight: FontWeight.w600)),
                  ),
                  const SizedBox(width: 10),
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.white,
                      side: const BorderSide(color: Colors.white70),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8)),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 8),
                    ),
                    onPressed: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                            builder: (_) =>
                                const CreateTransportRequestScreen()),
                      ).then((_) => _loadAllData());
                    },
                    child: const Text('New Request'),
                  ),
                ],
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
                'Active Orders',
                activeOrders.toString(),
                Icons.check_circle_outline,
                AppTheme.primary,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildMetricTile(
                'Open Requests',
                openRequests.toString(),
                Icons.pending_actions,
                Colors.orange.shade700,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: _buildMetricTile(
                'Delivered',
                deliveredShipments.toString(),
                Icons.done_all,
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

        // Recent Orders Header
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'Recent Orders & Bookings',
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
              icon: Icons.inventory_2_outlined,
              title: 'No active orders',
              subtitle:
                  'Create a transport request or accept a quotation to book carrier freight.',
            ),
          )
        else
          ..._bookings.take(3).map((b) => _buildBookingCard(b)),

        const SizedBox(height: 20),

        // Recent Sourcing Requests Header
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'My Sourcing Requests',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: AppTheme.textPrimary,
              ),
            ),
            TextButton(
              onPressed: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                      builder: (_) => const CreateTransportRequestScreen()),
                ).then((_) => _loadAllData());
              },
              child: const Text('Create New'),
            ),
          ],
        ),
        if (_requests.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 20),
            child: EmptyState(
              icon: Icons.assignment_outlined,
              title: 'No sourcing requests',
              subtitle:
                  'Submit a transport request to receive competitive quotations from carriers.',
            ),
          )
        else
          ..._requests.take(3).map((r) => _buildRequestCard(r)),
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

  // ── Tab 1: Produce Catalog ──────────────────────────────────────────────────

  Widget _buildProduceCatalogTab() {
    final categories = [
      'ALL',
      'GRAIN',
      'VEGETABLE',
      'FRUIT',
      'DAIRY',
      'SPICE',
      'PULSE',
      'OILSEED'
    ];

    final filtered = _crops.where((c) {
      final matchesCat = _selectedCategory == 'ALL' ||
          c.category.toUpperCase() == _selectedCategory;
      final matchesSearch = _searchQuery.isEmpty ||
          c.name.toLowerCase().contains(_searchQuery.toLowerCase()) ||
          c.category.toLowerCase().contains(_searchQuery.toLowerCase());
      return matchesCat && matchesSearch;
    }).toList();

    return Column(
      children: [
        // Search bar
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: TextField(
            onChanged: (v) => setState(() => _searchQuery = v),
            decoration: InputDecoration(
              hintText: 'Search crops by name or category...',
              prefixIcon: const Icon(Icons.search, size: 20),
              suffixIcon: _searchQuery.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear, size: 18),
                      onPressed: () => setState(() => _searchQuery = ''),
                    )
                  : null,
              filled: true,
              fillColor: AppTheme.surface,
              contentPadding: const EdgeInsets.symmetric(vertical: 12),
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
                borderSide: BorderSide(color: Colors.grey.shade300),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
                borderSide: BorderSide(color: Colors.grey.shade300),
              ),
            ),
          ),
        ),

        // Category filter chips
        SizedBox(
          height: 44,
          child: ListView.builder(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            itemCount: categories.length,
            itemBuilder: (ctx, i) {
              final cat = categories[i];
              final isSel = _selectedCategory == cat;
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: FilterChip(
                  label: Text(cat),
                  selected: isSel,
                  onSelected: (_) => setState(() => _selectedCategory = cat),
                  selectedColor: AppTheme.primaryLight,
                  checkmarkColor: AppTheme.primary,
                  labelStyle: TextStyle(
                    fontSize: 12,
                    fontWeight: isSel ? FontWeight.bold : FontWeight.normal,
                    color: isSel ? AppTheme.primary : AppTheme.textPrimary,
                  ),
                ),
              );
            },
          ),
        ),

        const SizedBox(height: 8),

        // Produce List
        Expanded(
          child: filtered.isEmpty
              ? const EmptyState(
                  icon: Icons.search_off,
                  title: 'No produce found',
                  subtitle:
                      'Try a different search keyword or category filter.',
                )
              : ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: filtered.length,
                  itemBuilder: (ctx, i) {
                    final crop = filtered[i];
                    return Card(
                      margin: const EdgeInsets.only(bottom: 12),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14)),
                      elevation: 0,
                      color: AppTheme.surface,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () => _showCropDetails(crop),
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: AppTheme.primaryLight,
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: const Icon(Icons.eco,
                                        color: AppTheme.primary, size: 22),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          crop.name,
                                          style: const TextStyle(
                                            fontSize: 16,
                                            fontWeight: FontWeight.bold,
                                            color: AppTheme.textPrimary,
                                          ),
                                        ),
                                        Text(
                                          crop.category,
                                          style: const TextStyle(
                                            fontSize: 12,
                                            color: AppTheme.textSecondary,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Icon(Icons.chevron_right,
                                      color: Colors.grey.shade400),
                                ],
                              ),
                              const SizedBox(height: 12),
                              Wrap(
                                spacing: 6,
                                runSpacing: 6,
                                children: [
                                  _buildInfoChip(
                                    Icons.timer_outlined,
                                    'Perishability: ${crop.perishabilityLevel}',
                                    _getPerishabilityColor(
                                        crop.perishabilityLevel),
                                  ),
                                  if (crop.requiresRefrigeration)
                                    _buildInfoChip(
                                      Icons.ac_unit,
                                      'Cold Chain',
                                      Colors.blue.shade700,
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  // ── Tab 2: Orders / Bookings ────────────────────────────────────────────────

  Widget _buildOrdersTab() {
    if (_bookings.isEmpty) {
      return const EmptyState(
        icon: Icons.local_shipping_outlined,
        title: 'No bookings found',
        subtitle: 'You have not confirmed any carrier freight bookings yet.',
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
                      const Icon(Icons.bookmark_outline,
                          size: 18, color: AppTheme.primary),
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
                      const Text('Estimated Rate',
                          style: TextStyle(
                              fontSize: 11, color: AppTheme.textSecondary)),
                      Text(
                        b.estimatedCost != null
                            ? '₹${b.estimatedCost!.toStringAsFixed(2)}'
                            : 'TBD',
                        style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: AppTheme.primary),
                      ),
                    ],
                  ),
                  if (b.tripId != null && b.tripId!.isNotEmpty)
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppTheme.primary,
                        side: const BorderSide(color: AppTheme.primary),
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
            'Invoices issued by logistics providers for completed trips will appear here.',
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
                          const Icon(Icons.receipt_outlined,
                              size: 18, color: AppTheme.primary),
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
                  if (inv.status == 'ISSUED') ...[
                    const Divider(height: 20),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.success,
                            foregroundColor: Colors.white,
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(8)),
                            padding: const EdgeInsets.symmetric(
                                horizontal: 14, vertical: 8),
                          ),
                          icon: const Icon(Icons.payment, size: 16),
                          label: const Text('Pay Invoice'),
                          onPressed: () async {
                            final ok = await showDialog<bool>(
                              context: context,
                              builder: (c) => AlertDialog(
                                title: const Text('Pay Invoice'),
                                content: Text(
                                    'Confirm payment of ₹${inv.totalAmount.toStringAsFixed(2)} for ${inv.invoiceNumber}?'),
                                actions: [
                                  TextButton(
                                      onPressed: () => Navigator.pop(c, false),
                                      child: const Text('Cancel')),
                                  ElevatedButton(
                                    style: ElevatedButton.styleFrom(
                                        backgroundColor: AppTheme.success),
                                    onPressed: () => Navigator.pop(c, true),
                                    child: const Text('Confirm Payment'),
                                  ),
                                ],
                              ),
                            );
                            if (ok == true) {
                              final res = await InvoiceService.updateStatus(
                                  inv.id, 'PAID');
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(
                                    content: Text(res['ok'] == true
                                        ? 'Invoice paid successfully!'
                                        : (res['message'] ??
                                            'Payment failed.')),
                                    backgroundColor: res['ok'] == true
                                        ? AppTheme.success
                                        : AppTheme.error,
                                  ),
                                );
                                _loadAllData();
                              }
                            }
                          },
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        );
      },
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
                  Text(
                    r.cropName ?? 'Cargo Request',
                    style: const TextStyle(
                        fontWeight: FontWeight.bold, fontSize: 15),
                  ),
                  StatusBadge(r.status),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                '${r.quantityTonnes} ${r.unit} • $pickup → $dest',
                style: const TextStyle(
                    fontSize: 13, color: AppTheme.textSecondary),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
