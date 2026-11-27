import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';

type ImportRow = {
  row: number;
  registration: string;
  name: string;
  hireDate: string;
  storeNumber: string;
  storeId: string | null;
  errors: string[];
};

@Injectable()
export class EmployeesImportService {
  constructor(private readonly prisma: PrismaService) {}

  private cellText(cell: ExcelJS.Cell): string {
    const value = cell.value;

    if (value === null || value === undefined) {
      return '';
    }

    if (typeof value === 'object' && !(value instanceof Date)) {
      return cell.text.trim();
    }

    return String(value).trim();
  }

  private parseDate(cell: ExcelJS.Cell): string {
    const value = cell.value;

    if (value instanceof Date) {
      return value.toISOString().slice(0, 10);
    }

    const text = this.cellText(cell);

    const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);

    let year: number;
    let month: number;
    let day: number;

    if (br) {
      day = Number(br[1]);
      month = Number(br[2]);
      year = Number(br[3]);
    } else if (iso) {
      year = Number(iso[1]);
      month = Number(iso[2]);
      day = Number(iso[3]);
    } else {
      return '';
    }

    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return '';
    }

    return date.toISOString().slice(0, 10);
  }

  async preview(file: Buffer) {
    if (!file?.length) {
      throw new BadRequestException('Arquivo Excel vazio.');
    }

    const workbook = new ExcelJS.Workbook();

    try {
      await workbook.xlsx.load(file as any);
    } catch {
      throw new BadRequestException('Arquivo Excel invalido.');
    }

    const sheet = workbook.worksheets[0];

    if (!sheet) {
      throw new BadRequestException(
        'A planilha nao possui abas.',
      );
    }

    const normalize = (value: string) =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();

    const columns = new Map<string, number>();

    sheet.getRow(1).eachCell((cell, column) => {
      columns.set(normalize(this.cellText(cell)), column);
    });

    const required = [
      'matricula',
      'nome',
      'data de admissao',
      'numero da loja',
    ];

    for (const column of required) {
      if (!columns.has(column)) {
        throw new BadRequestException(
          `Coluna obrigatoria ausente: ${column}.`,
        );
      }
    }

    const stores = await this.prisma.store.findMany();
    const employees = await this.prisma.employee.findMany({
      select: { registration: true },
    });

    const storeMap = new Map(
      stores.map((store) => [store.number, store]),
    );

    const existingRegistrations = new Set(
      employees.map((employee) => employee.registration),
    );

    const seenRegistrations = new Set<string>();
    const rows: ImportRow[] = [];

    for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
      const row = sheet.getRow(rowNumber);

      const registration = this.cellText(
        row.getCell(columns.get('matricula')!),
      );

      const name = this.cellText(
        row.getCell(columns.get('nome')!),
      );

      const dateCell = row.getCell(
        columns.get('data de admissao')!,
      );

      const storeNumber = this.cellText(
        row.getCell(columns.get('numero da loja')!),
      );

      if (
        !registration &&
        !name &&
        !this.cellText(dateCell) &&
        !storeNumber
      ) {
        continue;
      }

      const errors: string[] = [];
      const hireDate = this.parseDate(dateCell);
      const store = storeMap.get(storeNumber);

      if (!registration) {
        errors.push('Matricula obrigatoria.');
      } else {
        if (registration.length > 30) {
          errors.push('Matricula excede 30 caracteres.');
        }

        if (seenRegistrations.has(registration)) {
          errors.push('Matricula repetida na planilha.');
        }

        if (existingRegistrations.has(registration)) {
          errors.push('Matricula ja cadastrada.');
        }

        seenRegistrations.add(registration);
      }

      if (!name) {
        errors.push('Nome obrigatorio.');
      } else if (name.length > 150) {
        errors.push('Nome excede 150 caracteres.');
      }

      if (!hireDate) {
        errors.push('Data de admissao invalida.');
      }

      if (!store) {
        errors.push('Loja nao encontrada.');
      } else if (!store.active) {
        errors.push('Loja inativa.');
      }

      rows.push({
        row: rowNumber,
        registration,
        name,
        hireDate,
        storeNumber,
        storeId: store?.id ?? null,
        errors,
      });
    }

    return {
      totalRows: rows.length,
      validRows: rows.filter((row) => row.errors.length === 0).length,
      invalidRows: rows.filter((row) => row.errors.length > 0).length,
      rows,
    };
  }

  async confirm(file: Buffer) {
    const preview = await this.preview(file);

    if (preview.totalRows === 0) {
      throw new BadRequestException(
        'A planilha nao possui colaboradores para importar.',
      );
    }

    if (preview.invalidRows > 0) {
      throw new BadRequestException({
        message: 'Importacao bloqueada. Corrija os erros da planilha.',
        totalRows: preview.totalRows,
        validRows: preview.validRows,
        invalidRows: preview.invalidRows,
        rows: preview.rows,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const registrations = preview.rows.map(
        (row) => row.registration,
      );

      const existing = await tx.employee.findMany({
        where: {
          registration: {
            in: registrations,
          },
        },
        select: {
          registration: true,
        },
      });

      if (existing.length > 0) {
        throw new BadRequestException(
          'Existem matriculas que ja foram cadastradas. Refaca a validacao.',
        );
      }

      const storeIds = [
        ...new Set(
          preview.rows.map((row) => row.storeId),
        ),
      ].filter((id): id is string => id !== null);

      const activeStores = await tx.store.findMany({
        where: {
          id: {
            in: storeIds,
          },
          active: true,
        },
        select: {
          id: true,
        },
      });

      if (activeStores.length !== storeIds.length) {
        throw new BadRequestException(
          'Uma ou mais lojas foram alteradas. Refaca a validacao.',
        );
      }

      const result = await tx.employee.createMany({
        data: preview.rows.map((row) => ({
          registration: row.registration,
          name: row.name,
          hireDate: new Date(`${row.hireDate}T00:00:00.000Z`),
          storeId: row.storeId!,
        })),
      });

      return {
        message: 'Colaboradores importados com sucesso.',
        totalRows: preview.totalRows,
        imported: result.count,
        rejected: 0,
      };
    });
  }
}
