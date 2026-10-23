import 'package:flutter/material.dart';
import '../../core/auth_service.dart';
import '../../core/theme.dart';
import '../../core/constants.dart';
import '../../models/transport_request.dart';
import '../../services/transport_request_service.dart';
import 'my_requests_screen.dart';
import 'create_transport_request_screen.dart';
import 'request_details_screen.dart';

class FarmerDashboard extends StatefulWidget {
  const FarmerDashboard({super.key});

  @override
  State<FarmerDashboard> createState() => _FarmerDashboardState();
}

class _FarmerDashboardState extends State<FarmerDashboard> {
  int _currentIndex = 0;
  String _fullName = '';
  bool _loading = true;
  String? _error;
  int _activeRequests = 0;
  int _confirmedBookings = 0;
  int _completedDeliveries = 0;
  List<TransportRequest> _recentRequests = [];

  @override
  void initState() {
    super.initState();
    _loadDashboard();
  }

  Future<void> _loadDashboard() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    final name = await AuthService.getFullName();
    final results = await Future.wait([
      TransportRequestService.getMyRequests(status: 'OPEN', page: 1),
      TransportRequestService.getMyRequests(status: 'BOOKED', page: 1),
      TransportRequestService.getMyRequests(status: 'DELIVERED', page: 1),
      TransportRequestService.getMyRequests(page: 1),
    ]);

    if (!mounted) return;

    final failed = results.where((res) => res['ok'] != true).toList();
    if (failed.isNotEmpty) {
      setState(() {
        _fullName = name ?? '';
        _loading = false;
        _error =
            failed.first['message']?.toString() ?? 'Failed to load dashboard.';
      });
      return;
    }

    setState(() {
      _fullName = name ?? '';
      _activeRequests = _extractTotal(results[0]);
      _confirmedBookings = _extractTotal(results[1]);
      _completedDeliveries = _extractTotal(results[2]);
      _recentRequests = _extractRequests(results[3]).take(3).toList();
      _loading = false;
    });
  }

  Future<void> _logout() async {
    await AuthService.logout();
    if (!mounted) return;
    Navigator.pushReplacementNamed(context, AppRoutes.login);
  }

  void _navigateTo(Widget screen) {
    Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
  }

  void _openCreateRequest() {
    _navigateTo(const CreateTransportRequestScreen());
  }

  void _openMyRequests() {
    _navigateTo(const MyRequestsScreen());
  }

  void _onBottomNavTap(int index) {
    switch (index) {
      case 0:
        setState(() => _currentIndex = 0);
      case 1:
        _openMyRequests();
      case 2:
        _openCreateRequest();
      case 3:
        _showComingSoon('Profile');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: _buildAppBar(),
      body: _buildBody(),
      bottomNavigationBar: _buildBottomNav(),
    );
  }

  PreferredSizeWidget _buildAppBar() {
    return AppBar(
      automaticallyImplyLeading: false,
      backgroundColor: AppTheme.surface,
      elevation: 0,
      titleSpacing: 16,
      title: Row(
        children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(
              color: AppTheme.primaryLight,
              borderRadius: BorderRadius.circular(8),
            ),
            child: const Icon(Icons.agriculture,
                size: 18, color: AppTheme.primary),
          ),
          const SizedBox(width: 10),
          const Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                AppConstants.appName,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.primaryDark,
                ),
              ),
              Text(
                'Farmer Dashboard',
                style: TextStyle(fontSize: 11, color: AppTheme.textSecondary),
              ),
            ],
          ),
        ],
      ),
      actions: [
        IconButton(
          icon:
              const Icon(Icons.logout_outlined, color: AppTheme.textSecondary),
          tooltip: 'Sign out',
          onPressed: _logout,
        ),
        const SizedBox(width: 4),
      ],
      bottom: const PreferredSize(
        preferredSize: Size.fromHeight(1),
        child: Divider(height: 1, color: AppTheme.border),
      ),
    );
  }

  Widget _buildBody() {
    if (_loading) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.primary));
    }

    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                _error!,
                textAlign: TextAlign.center,
                style: const TextStyle(color: AppTheme.error),
              ),
              const SizedBox(height: 12),
              OutlinedButton(
                  onPressed: _loadDashboard, child: const Text('Retry')),
            ],
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadDashboard,
      color: AppTheme.primary,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _buildWelcomeSection(),
            const SizedBox(height: 20),
            _buildCreateRequestButton(),
            const SizedBox(height: 24),
            _buildSummaryCards(),
            const SizedBox(height: 28),
            _buildRecentRequests(),
            const SizedBox(height: 12),
          ],
        ),
      ),
    );
  }

  Widget _buildWelcomeSection() {
    final greeting =
        _fullName.isNotEmpty ? 'Welcome, $_fullName' : 'Welcome back';
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF16A34A), Color(0xFF22C55E)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  greeting,
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Arrange reliable transport for your crops and get ranked vehicle recommendations instantly.',
                  style: TextStyle(
                    fontSize: 13,
                    color: Color(0xFFDCFCE7),
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          const Icon(Icons.grass, size: 48, color: Color(0xFFDCFCE7)),
        ],
      ),
    );
  }

  Widget _buildCreateRequestButton() {
    return SizedBox(
      width: double.infinity,
      height: 52,
      child: ElevatedButton.icon(
        onPressed: _openCreateRequest,
        icon: const Icon(Icons.add_circle_outline, size: 20),
        label: const Text('Create Transport Request'),
        style: ElevatedButton.styleFrom(
          backgroundColor: AppTheme.primary,
          foregroundColor: Colors.white,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
        ),
      ),
    );
  }

  Widget _buildSummaryCards() {
    final cards = [
      _SummaryCardData(
        label: 'Active Requests',
        count: _activeRequests,
        icon: Icons.pending_outlined,
        color: const Color(0xFF2563EB),
        bg: const Color(0xFFEFF6FF),
      ),
      _SummaryCardData(
        label: 'Confirmed Bookings',
        count: _confirmedBookings,
        icon: Icons.check_circle_outline,
        color: AppTheme.primary,
        bg: AppTheme.primaryLight,
      ),
      _SummaryCardData(
        label: 'Completed',
        count: _completedDeliveries,
        icon: Icons.local_shipping_outlined,
        color: const Color(0xFF7C3AED),
        bg: const Color(0xFFF5F3FF),
      ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Overview',
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w600,
            color: AppTheme.textPrimary,
          ),
        ),
        const SizedBox(height: 12),
        LayoutBuilder(
          builder: (context, constraints) {
            final isWide = constraints.maxWidth > 500;
            if (isWide) {
              return Row(
                children: cards.indexed
                    .map((e) => Expanded(
                          child: Padding(
                            padding: EdgeInsets.only(
                                right: e.$1 < cards.length - 1 ? 12 : 0),
                            child: _SummaryCard(data: e.$2),
                          ),
                        ))
                    .toList(),
              );
            }
            return Column(
              children: cards
                  .map((d) => Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: _SummaryCard(data: d),
                      ))
                  .toList(),
            );
          },
        ),
      ],
    );
  }

  Widget _buildRecentRequests() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'Recent Transport Requests',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPrimary,
              ),
            ),
            TextButton(
              onPressed: _openMyRequests,
              child: const Text(
                'View all',
                style: TextStyle(color: AppTheme.primary, fontSize: 13),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        _recentRequests.isEmpty
            ? _buildEmptyState()
            : Column(
                children: _recentRequests
                    .map((request) => Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: _RecentRequestCard(
                            request: request,
                            onTap: () async {
                              await Navigator.push<bool>(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => RequestDetailsScreen(
                                      requestId: request.id),
                                ),
                              );
                              if (mounted) _loadDashboard();
                            },
                          ),
                        ))
                    .toList(),
              ),
      ],
    );
  }

  Widget _buildEmptyState() {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 24),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        children: [
          Container(
            width: 64,
            height: 64,
            decoration: const BoxDecoration(
              color: AppTheme.primaryLight,
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.local_shipping_outlined,
                size: 32, color: AppTheme.primary),
          ),
          const SizedBox(height: 16),
          const Text(
            'No transport requests yet',
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w600,
              color: AppTheme.textPrimary,
            ),
          ),
          const SizedBox(height: 6),
          const Text(
            'Create your first request to get ranked vehicle recommendations.',
            textAlign: TextAlign.center,
            style: TextStyle(
                fontSize: 13, color: AppTheme.textSecondary, height: 1.5),
          ),
          const SizedBox(height: 20),
          OutlinedButton.icon(
            onPressed: _openCreateRequest,
            icon: const Icon(Icons.add, size: 16),
            label: const Text('Create Request'),
            style: OutlinedButton.styleFrom(
              foregroundColor: AppTheme.primary,
              side: const BorderSide(color: AppTheme.primary),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(8)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBottomNav() {
    return NavigationBar(
      selectedIndex: _currentIndex,
      onDestinationSelected: _onBottomNavTap,
      backgroundColor: AppTheme.surface,
      indicatorColor: AppTheme.primaryLight,
      destinations: const [
        NavigationDestination(
          icon: Icon(Icons.dashboard_outlined),
          selectedIcon: Icon(Icons.dashboard, color: AppTheme.primary),
          label: 'Dashboard',
        ),
        NavigationDestination(
          icon: Icon(Icons.list_alt_outlined),
          selectedIcon: Icon(Icons.list_alt, color: AppTheme.primary),
          label: 'My Requests',
        ),
        NavigationDestination(
          icon: Icon(Icons.add_circle_outline, color: AppTheme.primary),
          label: 'Create',
        ),
        NavigationDestination(
          icon: Icon(Icons.person_outline),
          selectedIcon: Icon(Icons.person, color: AppTheme.primary),
          label: 'Profile',
        ),
      ],
    );
  }

  void _showComingSoon(String feature) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('$feature coming in next sprint'),
        backgroundColor: AppTheme.primary,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  int _extractTotal(Map<String, dynamic> res) {
    final data = res['data'] as Map<String, dynamic>? ?? {};
    final pagination = data['pagination'] as Map<String, dynamic>? ?? {};
    return (pagination['totalRecords'] as num?)?.toInt() ??
        (data['total'] as num?)?.toInt() ??
        ((data['data'] as List?)?.length ?? 0);
  }

  List<TransportRequest> _extractRequests(Map<String, dynamic> res) {
    final data = res['data'] as Map<String, dynamic>? ?? {};
    final raw = data['data'] as List<dynamic>? ?? [];
    return raw
        .whereType<Map<String, dynamic>>()
        .map(TransportRequest.fromJson)
        .toList();
  }
}

class _SummaryCardData {
  final String label;
  final int count;
  final IconData icon;
  final Color color;
  final Color bg;

  const _SummaryCardData({
    required this.label,
    required this.count,
    required this.icon,
    required this.color,
    required this.bg,
  });
}

class _SummaryCard extends StatelessWidget {
  final _SummaryCardData data;
  const _SummaryCard({required this.data});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: data.bg,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(data.icon, color: data.color, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${data.count}',
                  style: TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.bold,
                    color: data.color,
                  ),
                ),
                Text(
                  data.label,
                  style: const TextStyle(
                      fontSize: 12, color: AppTheme.textSecondary),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _RecentRequestCard extends StatelessWidget {
  final TransportRequest request;
  final VoidCallback onTap;

  const _RecentRequestCard({required this.request, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.border),
        ),
        child: Row(
          children: [
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: AppTheme.primaryLight,
                borderRadius: BorderRadius.circular(9),
              ),
              child: const Icon(Icons.local_shipping_outlined,
                  color: AppTheme.primary, size: 19),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(request.cropName ?? 'Transport Request',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppTheme.textPrimary)),
                  const SizedBox(height: 3),
                  Text(
                      '${request.quantityTonnes} ${request.unit} - ${request.status}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                          fontSize: 12, color: AppTheme.textSecondary)),
                ],
              ),
            ),
            const Icon(Icons.chevron_right, color: AppTheme.textSecondary),
          ],
        ),
      ),
    );
  }
}
