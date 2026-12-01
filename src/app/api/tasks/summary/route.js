import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';
import {
  formatTaskForUI,
  handleTaskApiError,
  LEGACY_DIVISION_LABELS,
} from '@/lib/taskValidation';
import { filterTasksForToday, toWibDateKey } from '@/lib/taskDates';
import {
  BREEDING_STATUS_LABELS,
  computeRealTimeFishAge,
  RACK_QC_STATUS_LABELS,
} from '@/lib/farmInventory';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request) {
  try {
    await requirePermission(request, 'tasks:overview_view');

    const now = new Date();
    const todayKey = toWibDateKey(now);

    const [
      taskRows,
      roleRows,
      paidOrdersCount,
      processingPackingGroups,
      breedingGroups,
      pondsRows,
      rackRows,
      liveProductStats,
      injectionStats,
    ] = await Promise.all([
      prisma.farmTask.findMany({
        include: {
          shift: {
            select: { id: true, name: true, startTime: true, endTime: true, color: true },
          },
        },
        orderBy: [{ orderIndex: 'asc' }, { createdAt: 'desc' }],
      }),
      prisma.role.findMany({ select: { slug: true, name: true } }),
      prisma.order.count({ where: { status: 'PAID' } }),
      prisma.order.groupBy({
        by: ['packingStatus'],
        where: { status: 'PROCESSING' },
        _count: { id: true },
      }),
      prisma.breedingProgram.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
      prisma.fishPond.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          capacity: true,
          batches: {
            where: { status: 'ACTIVE' },
            select: {
              id: true,
              strain: true,
              currentQty: true,
              deadOrCulledQty: true,
              hatchDate: true,
              targetMoveAgeDays: true,
            },
          },
        },
      }),
      prisma.fishRackGroup.findMany({
        select: {
          id: true,
          rackCode: true,
          qcStatus: true,
          currentQty: true,
          injectedQty: true,
          deadQty: true,
        },
      }),
      prisma.product.aggregate({
        where: {
          isArchived: false,
          OR: [{ department: { isLiveFish: true } }, { departmentId: null }],
        },
        _count: { id: true },
        _sum: { quantity: true },
      }),
      prisma.fishStockInjection.aggregate({
        _count: { id: true },
        _sum: { quantityInjected: true },
      }),
    ]);

    // 1. Board & List Tugas Summary (WIB Today)
    const roleMap = new Map(roleRows.map((r) => [r.slug, r.name]));
    const formattedTasks = taskRows.map(formatTaskForUI);
    const todayTasks = filterTasksForToday(formattedTasks, todayKey);

    let todo = 0;
    let inProgress = 0;
    let completed = 0;
    let urgent = 0;
    let routineCount = 0;
    let adhocCount = 0;

    const divAcc = new Map();

    for (const t of todayTasks) {
      if (t.status === 'COMPLETED') completed += 1;
      else if (t.status === 'IN_PROGRESS') inProgress += 1;
      else todo += 1;

      if (t.status !== 'COMPLETED' && (t.priority === 'URGENT' || t.taskType === 'ADHOC')) {
        urgent += 1;
      }
      if (t.taskType === 'ROUTINE') routineCount += 1;
      else adhocCount += 1;

      const divKey = t.division || 'admin';
      if (!divAcc.has(divKey)) {
        divAcc.set(divKey, {
          division: divKey,
          label: roleMap.get(divKey) || LEGACY_DIVISION_LABELS[divKey] || divKey,
          todo: 0,
          inProgress: 0,
          completed: 0,
          total: 0,
        });
      }
      const bucket = divAcc.get(divKey);
      bucket.total += 1;
      if (t.status === 'COMPLETED') bucket.completed += 1;
      else if (t.status === 'IN_PROGRESS') bucket.inProgress += 1;
      else bucket.todo += 1;
    }

    const totalTasks = todayTasks.length;
    const completionRate = totalTasks > 0 ? Math.round((completed / totalTasks) * 100) : 0;

    const tasksSummary = {
      total: totalTasks,
      todo,
      inProgress,
      completed,
      urgent,
      routineCount,
      adhocCount,
      completionRate,
      statusChart: [
        { key: 'COMPLETED', label: 'Complete', count: completed },
        { key: 'IN_PROGRESS', label: 'In Progress', count: inProgress },
        { key: 'TODO', label: 'To Do', count: todo },
      ],
      byDivision: Array.from(divAcc.values()).sort((a, b) => b.total - a.total),
    };

    // 2. Packing Pipeline Summary
    const packMap = new Map(
      processingPackingGroups.map((g) => [g.packingStatus || 'PENDING', g._count.id])
    );
    const pendingBagging = packMap.get('PENDING') || 0;
    const bagged = packMap.get('BAGGED') || 0;
    const readyPickup = packMap.get('READY_FOR_PICKUP') || 0;
    const pickedUp = packMap.get('PICKED_UP') || 0;
    const processingTotal = pendingBagging + bagged + readyPickup + pickedUp;

    const packingSummary = {
      waitingLabelCount: paidOrdersCount,
      processingTotal,
      pendingBagging,
      bagged,
      readyPickup,
      pickedUp,
      pipelineChart: [
        { stage: 'Siap Resi', count: paidOrdersCount },
        { stage: 'Belum Packing', count: pendingBagging },
        { stage: 'Bagging', count: bagged },
        { stage: 'Siap Kurir', count: readyPickup },
      ],
    };

    // 3. Farm & Fish Stock Summary
    const breedMap = new Map(breedingGroups.map((b) => [b.status, b._count.id]));
    const pairingCount = breedMap.get('PAIRING') || 0;
    const eggsLaidCount = breedMap.get('EGGS_LAID') || 0;
    const hatchedCount = breedMap.get('HATCHED') || 0;
    const pouredCount = breedMap.get('POURED_TO_POND') || 0;
    const failedCount = breedMap.get('FAILED') || 0;
    const activeEmberCount = pairingCount + eggsLaidCount + hatchedCount;

    let filledPonds = 0;
    let totalPondFish = 0;
    let readyMoveBatches = 0;
    let totalPondDead = 0;

    for (const pond of pondsRows) {
      const batches = Array.isArray(pond.batches) ? pond.batches : [];
      if (batches.length > 0) filledPonds += 1;
      for (const b of batches) {
        totalPondFish += b.currentQty || 0;
        totalPondDead += b.deadOrCulledQty || 0;
        const age = computeRealTimeFishAge(b.hatchDate, now);
        if ((age?.days || 0) >= (b.targetMoveAgeDays || 45)) {
          readyMoveBatches += 1;
        }
      }
    }

    const qcAcc = new Map([
      ['GROOMING_MUTATION', { status: 'GROOMING_MUTATION', label: RACK_QC_STATUS_LABELS.GROOMING_MUTATION, blocks: 0, qty: 0 }],
      ['READY_FOR_SALE', { status: 'READY_FOR_SALE', label: RACK_QC_STATUS_LABELS.READY_FOR_SALE, blocks: 0, qty: 0 }],
      ['QUARANTINE', { status: 'QUARANTINE', label: RACK_QC_STATUS_LABELS.QUARANTINE, blocks: 0, qty: 0 }],
      ['EMPTY', { status: 'EMPTY', label: RACK_QC_STATUS_LABELS.EMPTY, blocks: 0, qty: 0 }],
    ]);

    let activeRackBlocks = 0;
    let totalRackFish = 0;
    let readySaleRackQty = 0;
    let totalRackInjected = 0;

    for (const r of rackRows) {
      if ((r.currentQty || 0) > 0) activeRackBlocks += 1;
      totalRackFish += r.currentQty || 0;
      totalRackInjected += r.injectedQty || 0;
      if (r.qcStatus === 'READY_FOR_SALE') readySaleRackQty += r.currentQty || 0;

      const row = qcAcc.get(r.qcStatus);
      if (row) {
        row.blocks += 1;
        row.qty += r.currentQty || 0;
      }
    }

    const catalogProductsCount = liveProductStats._count?.id || 0;
    const catalogTotalStock = liveProductStats._sum?.quantity || 0;

    const farmSummary = {
      breeding: {
        total: pairingCount + eggsLaidCount + hatchedCount + pouredCount + failedCount,
        activeEmber: activeEmberCount,
        pairing: pairingCount,
        eggsLaid: eggsLaidCount,
        hatched: hatchedCount,
        poured: pouredCount,
        failed: failedCount,
        statusChart: [
          { label: BREEDING_STATUS_LABELS.PAIRING, count: pairingCount },
          { label: BREEDING_STATUS_LABELS.EGGS_LAID, count: eggsLaidCount },
          { label: BREEDING_STATUS_LABELS.HATCHED, count: hatchedCount },
          { label: BREEDING_STATUS_LABELS.POURED_TO_POND, count: pouredCount },
        ],
      },
      ponds: {
        total: pondsRows.length,
        filled: filledPonds,
        empty: Math.max(0, pondsRows.length - filledPonds),
        totalFish: totalPondFish,
        readyMoveBatches,
        totalDead: totalPondDead,
      },
      racks: {
        totalBlocks: rackRows.length,
        activeBlocks: activeRackBlocks,
        totalFish: totalRackFish,
        readySaleQty: readySaleRackQty,
        totalInjected: totalRackInjected,
        qcChart: Array.from(qcAcc.values()),
      },
      catalog: {
        productCount: catalogProductsCount,
        totalStock: catalogTotalStock,
        injectionEvents: injectionStats._count?.id || 0,
        totalInjectedEver: injectionStats._sum?.quantityInjected || 0,
      },
      funnelChart: [
        { stage: 'Lubuk', qty: totalPondFish },
        { stage: 'Rak Mutasi', qty: totalRackFish - readySaleRackQty },
        { stage: 'Rak Siap Jual', qty: readySaleRackQty },
        { stage: 'Katalog', qty: catalogTotalStock },
      ],
    };

    return NextResponse.json({
      generatedAt: now.toISOString(),
      todayKey,
      tasks: tasksSummary,
      packing: packingSummary,
      farm: farmSummary,
    });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/tasks/summary');
  }
}
