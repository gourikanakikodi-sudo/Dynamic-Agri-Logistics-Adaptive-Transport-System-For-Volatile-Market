import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';

class AdminProvidersScreen extends StatefulWidget {
  const AdminProvidersScreen({super.key});
  @override
  State<AdminProvidersScreen> createState() => _State();
}

class _State extends State<AdminProvidersScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tab;

  // Pending tab
  List<Map<String, dynamic>> _pending = [];
  bool _loadingPending = true;
  String? _errorPending;

  // All tab
  List<Map<String, dynamic>> _all = [];
  bool _loadingAll = true;
  String? _errorAll;
  String? _vFilter;

  @override
  void initState() {
    super.initState();
    _tab = TabController(length: 2, vsync: this);
    _loadPending();
    _loadAll();
  }

  @override
  void dispose() {
    _tab.dispose();
    super.dispose();
  }

  Future<void> _loadPending() async {
    setState(() {
      _loadingPending = true;
      _errorPending = null;
    });
    final res = await AdminService.getPendingProviders(limit: 50);
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _pending = AdminService.extractList(res);
        _loadingPending = false;
      });
    } else {
      setState(() {
        _errorPending = res['message']?.toString();
        _loadingPending = false;
      });
    }
  }

  Future<void> _loadAll() async {
    setState(() {
      _loadingAll = true;
      _errorAll = null;
    });
    final res = await AdminService.listProviders(
        verificationStatus: _vFilter, limit: 50);
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _all = AdminService.extractList(res);
        _loadingAll = false;
      });
    } else {
      setState(() {
        _errorAll = res['message']?.toString();
        _loadingAll = false;
      });
    }
  }

  Future<void> _approve(String id) async {
    final res = await AdminService.approveProvider(id);
    if (!mounted) return;
    if (res['ok'] == true) {
      _snack('Provider approved successfully!', AppTheme.primary);
      _loadPending();
      _loadAll();
    } else {
      _snack(res['message']?.toString() ?? 'Approval failed.', AppTheme.error);
    }
  }

  Future<void> _reject(String id) async {
    final reason = await _reasonDialog(
      'Reject Provider',
      isRequired: true,
      minLength: 10,
      hint: 'Enter reason for rejection (min 10 characters)...',
    );
    if (reason == null) return;
    final res = await AdminService.rejectProvider(id, reason: reason);
    if (!mounted) return;
    if (res['ok'] == true) {
      _snack('Provider rejected.', AppTheme.error);
      _loadPending();
      _loadAll();
    } else {
      _snack(res['message']?.toString() ?? 'Rejection failed.', AppTheme.error);
    }
  }

  Future<void> _suspend(String id) async {
    final reason = await _reasonDialog(
      'Suspend Provider',
      isRequired: false,
      hint: 'Reason for suspension (optional)...',
    );
    if (reason == null) return;
    final res = await AdminService.suspendProvider(id,
        reason: reason.isNotEmpty ? reason : null);
    if (!mounted) return;
    if (res['ok'] == true) {
      _snack('Provider suspended.', AppTheme.driverColor);
      _loadPending();
      _loadAll();
    } else {
      _snack(
          res['message']?.toString() ?? 'Suspension failed.', AppTheme.error);
    }
  }

  void _showProviderDetails(Map<String, dynamic> provider) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _ProviderDetailsSheet(
        provider: provider,
        onApprove: () {
          Navigator.pop(ctx);
          _approve(provider['_id'].toString());
        },
        onReject: () {
          Navigator.pop(ctx);
          _reject(provider['_id'].toString());
        },
        onSuspend: () {
          Navigator.pop(ctx);
          _suspend(provider['_id'].toString());
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      body: Column(children: [
        _buildHeader(),
        TabBar(
          controller: _tab,
          labelColor: AppTheme.adminColor,
          unselectedLabelColor: AppTheme.textSecondary,
          indicatorColor: AppTheme.adminColor,
          tabs: [
            Tab(text: 'Pending (${_pending.length})'),
            Tab(text: 'All (${_all.length})'),
          ],
        ),
        Expanded(
            child: TabBarView(
          controller: _tab,
          children: [_buildPending(), _buildAll()],
        )),
      ]),
    );
  }

  Widget _buildHeader() {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
      color: AppTheme.surface,
      child: const Row(children: [
        Icon(Icons.local_shipping_outlined,
            size: 18, color: AppTheme.adminColor),
        SizedBox(width: 8),
        Text('Logistics Providers',
            style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPrimary)),
      ]),
    );
  }

  Widget _buildPending() {
    if (_loadingPending) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.adminColor));
    }
    if (_errorPending != null) {
      return ErrorState(message: _errorPending!, onRetry: _loadPending);
    }
    if (_pending.isEmpty) {
      return const EmptyState(
        icon: Icons.check_circle_outline,
        title: 'No pending providers',
        subtitle: 'All providers have been reviewed.',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadPending,
      color: AppTheme.adminColor,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _pending.length,
        itemBuilder: (_, i) => _ProviderCard(
          provider: _pending[i],
          onTap: () => _showProviderDetails(_pending[i]),
          onApprove: () => _approve(_pending[i]['_id'].toString()),
          onReject: () => _reject(_pending[i]['_id'].toString()),
          onSuspend: null,
        ),
      ),
    );
  }

  Widget _buildAll() {
    return Column(children: [
      // Status filter
      SizedBox(
        height: 40,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          itemCount: 5,
          separatorBuilder: (_, __) => const SizedBox(width: 6),
          itemBuilder: (_, i) {
            final opts = [null, 'PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED'];
            final v = opts[i];
            final sel = _vFilter == v;
            return GestureDetector(
              onTap: () {
                setState(() => _vFilter = v);
                _loadAll();
              },
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                decoration: BoxDecoration(
                  color: sel ? AppTheme.adminColor : AppTheme.surface,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(
                      color: sel ? AppTheme.adminColor : AppTheme.border),
                ),
                child: Center(
                    child: Text(v ?? 'All',
                        style: TextStyle(
                            fontSize: 11,
                            color: sel ? Colors.white : AppTheme.textPrimary))),
              ),
            );
          },
        ),
      ),
      Expanded(
          child: _loadingAll
              ? const Center(
                  child: CircularProgressIndicator(color: AppTheme.adminColor))
              : _errorAll != null
                  ? ErrorState(message: _errorAll!, onRetry: _loadAll)
                  : _all.isEmpty
                      ? const EmptyState(
                          icon: Icons.local_shipping_outlined,
                          title: 'No providers',
                          subtitle: 'No providers match the filter.')
                      : RefreshIndicator(
                          onRefresh: _loadAll,
                          color: AppTheme.adminColor,
                          child: ListView.builder(
                            padding: const EdgeInsets.all(16),
                            itemCount: _all.length,
                            itemBuilder: (_, i) => _ProviderCard(
                              provider: _all[i],
                              onTap: () => _showProviderDetails(_all[i]),
                              onApprove: _all[i]['verificationStatus'] !=
                                      'VERIFIED'
                                  ? () => _approve(_all[i]['_id'].toString())
                                  : null,
                              onReject:
                                  _all[i]['verificationStatus'] == 'PENDING'
                                      ? () => _reject(_all[i]['_id'].toString())
                                      : null,
                              onSuspend: _all[i]['verificationStatus'] ==
                                      'VERIFIED'
                                  ? () => _suspend(_all[i]['_id'].toString())
                                  : null,
                            ),
                          ),
                        )),
    ]);
  }

  Future<String?> _reasonDialog(
    String title, {
    required bool isRequired,
    int minLength = 0,
    String? hint,
  }) async {
    final ctrl = TextEditingController();
    String? localError;

    return showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: Text(title, style: const TextStyle(fontSize: 16)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: ctrl,
                maxLines: 3,
                decoration: InputDecoration(
                  hintText: hint ?? 'Enter reason...',
                  errorText: localError,
                  border: const OutlineInputBorder(),
                ),
                onChanged: (_) {
                  if (localError != null) {
                    setDlgState(() => localError = null);
                  }
                },
              ),
              if (isRequired && minLength > 0)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    'Minimum $minLength characters required.',
                    style: const TextStyle(
                        fontSize: 11, color: AppTheme.textSecondary),
                  ),
                ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () {
                final txt = ctrl.text.trim();
                if (isRequired && txt.length < minLength) {
                  setDlgState(() {
                    localError = 'Please enter at least $minLength characters.';
                  });
                  return;
                }
                Navigator.pop(ctx, txt);
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.adminColor,
              ),
              child: const Text('Confirm'),
            ),
          ],
        ),
      ),
    );
  }

  void _snack(String msg, Color c) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(msg),
        backgroundColor: c,
        behavior: SnackBarBehavior.floating));
  }
}

class _ProviderCard extends StatelessWidget {
  final Map<String, dynamic> provider;
  final VoidCallback onTap;
  final VoidCallback? onApprove;
  final VoidCallback? onReject;
  final VoidCallback? onSuspend;

  const _ProviderCard({
    required this.provider,
    required this.onTap,
    this.onApprove,
    this.onReject,
    this.onSuspend,
  });

  @override
  Widget build(BuildContext context) {
    final name = provider['companyName']?.toString() ?? '—';
    final owner = provider['ownerName']?.toString() ?? '—';
    final vStatus = provider['verificationStatus']?.toString() ?? '—';
    final email = provider['contactEmail']?.toString() ?? '—';
    final type =
        provider['providerType']?.toString().replaceAll('_', ' ') ?? '—';
    final docs = (provider['documents'] as List?) ?? [];

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 0,
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(10),
          side: const BorderSide(color: AppTheme.border)),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(
                  child: Text(name,
                      style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppTheme.textPrimary))),
              StatusBadge(vStatus),
            ]),
            const SizedBox(height: 6),
            Text('$owner  •  $type',
                style: const TextStyle(
                    fontSize: 12, color: AppTheme.textSecondary)),
            Text(email,
                style: const TextStyle(
                    fontSize: 11, color: AppTheme.textSecondary)),
            const SizedBox(height: 6),
            Row(children: [
              Icon(Icons.description_outlined,
                  size: 13,
                  color: docs.isNotEmpty
                      ? AppTheme.primary
                      : AppTheme.textSecondary),
              const SizedBox(width: 4),
              Text(
                '${docs.length} document(s) submitted',
                style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w500,
                    color: docs.isNotEmpty
                        ? AppTheme.primary
                        : AppTheme.textSecondary),
              ),
              const Spacer(),
              const Text('View details',
                  style: TextStyle(fontSize: 11, color: AppTheme.adminColor)),
              const SizedBox(width: 2),
              const Icon(Icons.arrow_forward_ios,
                  size: 10, color: AppTheme.adminColor),
            ]),
            if (onApprove != null || onReject != null || onSuspend != null) ...[
              const SizedBox(height: 12),
              Row(children: [
                if (onApprove != null)
                  Expanded(
                      child: ElevatedButton(
                    onPressed: onApprove,
                    style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.primary,
                        minimumSize: const Size(0, 36),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8))),
                    child:
                        const Text('Approve', style: TextStyle(fontSize: 12)),
                  )),
                if (onApprove != null && onReject != null)
                  const SizedBox(width: 8),
                if (onReject != null)
                  Expanded(
                      child: OutlinedButton(
                    onPressed: onReject,
                    style: OutlinedButton.styleFrom(
                        foregroundColor: AppTheme.error,
                        side: const BorderSide(color: AppTheme.error),
                        minimumSize: const Size(0, 36),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8))),
                    child: const Text('Reject', style: TextStyle(fontSize: 12)),
                  )),
                if (onSuspend != null)
                  Expanded(
                      child: OutlinedButton(
                    onPressed: onSuspend,
                    style: OutlinedButton.styleFrom(
                        foregroundColor: AppTheme.driverColor,
                        side: const BorderSide(color: AppTheme.driverColor),
                        minimumSize: const Size(0, 36),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8))),
                    child:
                        const Text('Suspend', style: TextStyle(fontSize: 12)),
                  )),
              ]),
            ],
          ]),
        ),
      ),
    );
  }
}

class _ProviderDetailsSheet extends StatelessWidget {
  final Map<String, dynamic> provider;
  final VoidCallback onApprove;
  final VoidCallback onReject;
  final VoidCallback onSuspend;

  const _ProviderDetailsSheet({
    required this.provider,
    required this.onApprove,
    required this.onReject,
    required this.onSuspend,
  });

  @override
  Widget build(BuildContext context) {
    final name = provider['companyName']?.toString() ?? '—';
    final owner = provider['ownerName']?.toString() ?? '—';
    final vStatus = provider['verificationStatus']?.toString() ?? 'PENDING';
    final type =
        provider['providerType']?.toString().replaceAll('_', ' ') ?? '—';
    final email = provider['contactEmail']?.toString() ?? '—';
    final phone = provider['contactPhone']?.toString() ?? '—';
    final regNo = provider['registrationNumber']?.toString();
    final gstNo = provider['gstNumber']?.toString();
    final panNo = provider['panNumber']?.toString();
    final rejection = provider['rejectionReason']?.toString();
    final docs = (provider['documents'] as List?) ?? [];
    final zones = (provider['serviceZones'] as List?) ?? [];
    final address = provider['address'] as Map<String, dynamic>? ?? {};

    final street = address['street']?.toString() ?? '';
    final city = address['city']?.toString() ?? '';
    final state = address['state']?.toString() ?? '';
    final pin = address['pinCode']?.toString() ?? '';
    final fullAddr =
        [street, city, state, pin].where((s) => s.isNotEmpty).join(', ');

    return Container(
      height: MediaQuery.of(context).size.height * 0.85,
      decoration: const BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Column(children: [
        // Drag handle
        Container(
          margin: const EdgeInsets.only(top: 10, bottom: 6),
          width: 40,
          height: 4,
          decoration: BoxDecoration(
            color: AppTheme.border,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        // Header
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
          child: Row(children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name,
                      style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                          color: AppTheme.textPrimary)),
                  const SizedBox(height: 2),
                  Text('$owner  •  $type',
                      style: const TextStyle(
                          fontSize: 12, color: AppTheme.textSecondary)),
                ],
              ),
            ),
            StatusBadge(vStatus),
          ]),
        ),
        const Divider(height: 1, color: AppTheme.border),
        // Scrollable content
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              // Rejection alert if applicable
              if (rejection != null && rejection.isNotEmpty) ...[
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFEF2F2),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                        color: AppTheme.error.withValues(alpha: 0.3)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Row(children: [
                        Icon(Icons.error_outline,
                            color: AppTheme.error, size: 16),
                        SizedBox(width: 6),
                        Text('Rejection / Review Notes',
                            style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.bold,
                                color: AppTheme.error)),
                      ]),
                      const SizedBox(height: 4),
                      Text(rejection,
                          style: const TextStyle(
                              fontSize: 12, color: Color(0xFF7F1D1D))),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
              ],

              // Contact & Address section
              _sectionTitle('Contact & Location'),
              _infoRow('Email', email),
              _infoRow('Phone', phone),
              _infoRow('Address', fullAddr.isNotEmpty ? fullAddr : '—'),
              const SizedBox(height: 16),

              // Business Registration section
              _sectionTitle('Business Registration & Tax'),
              _infoRow('Registration No.',
                  regNo?.isNotEmpty == true ? regNo! : 'Not provided'),
              _infoRow('GST Number',
                  gstNo?.isNotEmpty == true ? gstNo! : 'Not provided'),
              _infoRow('PAN Number',
                  panNo?.isNotEmpty == true ? panNo! : 'Not provided'),
              const SizedBox(height: 16),

              // Service Zones
              _sectionTitle('Service Zones (${zones.length})'),
              if (zones.isEmpty)
                const Text('No service zones assigned',
                    style:
                        TextStyle(fontSize: 12, color: AppTheme.textSecondary))
              else
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: zones
                      .map((z) => Chip(
                            label: Text(z.toString(),
                                style: const TextStyle(fontSize: 11)),
                            backgroundColor: const Color(0xFFF3F4F6),
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                            materialTapTargetSize:
                                MaterialTapTargetSize.shrinkWrap,
                          ))
                      .toList(),
                ),
              const SizedBox(height: 20),

              // Submitted Verification Documents section
              _sectionTitle('Verification Documents (${docs.length})'),
              if (docs.isEmpty)
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF9FAFB),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: AppTheme.border),
                  ),
                  child: const Row(children: [
                    Icon(Icons.info_outline,
                        size: 18, color: AppTheme.textSecondary),
                    SizedBox(width: 8),
                    Text('No verification documents uploaded yet.',
                        style: TextStyle(
                            fontSize: 12, color: AppTheme.textSecondary)),
                  ]),
                )
              else
                ...docs.map((d) {
                  final dt = d['docType']?.toString().replaceAll('_', ' ') ??
                      'DOCUMENT';
                  final uploaded = d['uploadedAt']?.toString() ?? '';
                  final url = d['url']?.toString() ?? '';
                  return Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppTheme.surface,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: AppTheme.border),
                    ),
                    child: Row(children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEFF6FF),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: const Icon(Icons.picture_as_pdf_outlined,
                            size: 20, color: Color(0xFF2563EB)),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(dt,
                                style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: AppTheme.textPrimary)),
                            if (uploaded.isNotEmpty)
                              Text('Uploaded: ${_fmtDate(uploaded)}',
                                  style: const TextStyle(
                                      fontSize: 11,
                                      color: AppTheme.textSecondary)),
                          ],
                        ),
                      ),
                      if (url.isNotEmpty)
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: const Color(0xFFECFDF5),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: const Text('Attached',
                              style: TextStyle(
                                  fontSize: 10,
                                  color: Color(0xFF059669),
                                  fontWeight: FontWeight.w600)),
                        ),
                    ]),
                  );
                }),
              const SizedBox(height: 24),
            ],
          ),
        ),
        // Action buttons bar at bottom
        Container(
          padding: const EdgeInsets.all(16),
          decoration: const BoxDecoration(
            color: AppTheme.surface,
            border: Border(top: BorderSide(color: AppTheme.border)),
          ),
          child: Row(children: [
            if (vStatus != 'VERIFIED') ...[
              Expanded(
                child: ElevatedButton.icon(
                  onPressed: onApprove,
                  icon: const Icon(Icons.check, size: 16),
                  label: const Text('Approve Provider'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.primary,
                    minimumSize: const Size(0, 44),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8)),
                  ),
                ),
              ),
              const SizedBox(width: 10),
            ],
            if (vStatus == 'PENDING') ...[
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: onReject,
                  icon: const Icon(Icons.close, size: 16),
                  label: const Text('Reject'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppTheme.error,
                    side: const BorderSide(color: AppTheme.error),
                    minimumSize: const Size(0, 44),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8)),
                  ),
                ),
              ),
            ],
            if (vStatus == 'VERIFIED') ...[
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: onSuspend,
                  icon: const Icon(Icons.block, size: 16),
                  label: const Text('Suspend Provider'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppTheme.driverColor,
                    side: const BorderSide(color: AppTheme.driverColor),
                    minimumSize: const Size(0, 44),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8)),
                  ),
                ),
              ),
            ],
          ]),
        ),
      ]),
    );
  }

  Widget _sectionTitle(String title) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        title,
        style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.bold,
            color: AppTheme.textPrimary),
      ),
    );
  }

  Widget _infoRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(
          width: 120,
          child: Text(label,
              style:
                  const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
        ),
        Expanded(
          child: Text(value,
              style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w500,
                  color: AppTheme.textPrimary)),
        ),
      ]),
    );
  }

  static String _fmtDate(String iso) {
    try {
      final d = DateTime.parse(iso).toLocal();
      return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
    } catch (_) {
      return iso.length > 10 ? iso.substring(0, 10) : iso;
    }
  }
}
