import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';

type ImportRow = {
  row: number;
  number: string;
  name: string;
  errors: string[];
};

@Injectable()
export class StoresImportService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeHeader(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  }

  private cellText(cell: ExcelJS.Cell): string {
    return cell.text.trim();
  }

  async preview(file: Buffer) {
    if (!file?.length) {
      throw new BadRequestException('Arquivo Excel vazio.');
    }

    const workbook = new ExcelJS.Workbook();

    try {
      await workbook.xlsx.load(
        file as unknown as Parameters<typeof workbook.xlsx.load>[0],
      );
    } catch {
      throw new BadRequestException(
        'Arquivo Excel invalido ou corrompido.',
      );
    }

    const sheet = workbook.worksheets[0];

    if (!sheet) {
      throw new BadRequestException(
        'A planilha nao possui abas.',
      );
    }

    const headers = new Map<string, number>();

    sheet.getRow(1).eachCell((cell, column) => {
      const header = this.normalizeHeader(this.cellText(cell));
      headers.set(header, column);
    });

    const numberColumn = headers.get('numero da loja');
    const nameColumn = headers.get('nome da loja');

    if (!numberColumn) {
      throw new BadRequestException(
        'Coluna obrigatoria ausente: Numero da Loja.',
      );
    }

    if (!nameColumn) {
      throw new BadRequestException(
        'Coluna obrigatoria ausente: Nome da Loja.',
      );
    }

    const existingStores = await this.prisma.store.findMany({
      select: {
        number: true,
      },
    });

    const existingNumbers = new Set(
      existingStores.map((store) => store.number),
    );

    const seenNumbers = new Set<string>();
    const rows: ImportRow[] = [];

    for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
      const excelRow = sheet.getRow(rowNumber);

      const number = this.cellText(
        excelRow.getCell(numberColumn),
      );

      const name = this.cellText(
        excelRow.getCell(nameColumn),
      );

      if (!number && !name) {
        continue;
      }

      const errors: string[] = [];

      if (!number) {
        errors.push('Numero da loja obrigatorio.');
      } else {
        if (number.length > 30) {
          errors.push('Numero da loja excede 30 caracteres.');
        }

        if (seenNumbers.has(number)) {
          errors.push('Numero repetido na planilha.');
        }

        if (existingNumbers.has(number)) {
          errors.push('Loja ja cadastrada.');
        }

        seenNumbers.add(number);
      }

      if (!name) {
        errors.push('Nome da loja obrigatorio.');
      } else if (name.length > 150) {
        errors.push('Nome da loja excede 150 caracteres.');
      }

      rows.push({
        row: rowNumber,
        number,
        name,
        errors,
      });
    }

    return {
      totalRows: rows.length,
      validRows: rows.filter(
        (row) => row.errors.length === 0,
      ).length,
      invalidRows: rows.filter(
        (row) => row.errors.length > 0,
      ).length,
      rows,
    };
  }

  async confirm(file: Buffer) {
    const preview = await this.preview(file);

    if (preview.totalRows === 0) {
      throw new BadRequestException(
        'A planilha nao possui lojas para importar.',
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
      const numbers = preview.rows.map(
        (row) => row.number,
      );

      const existing = await tx.store.findMany({
        where: {
          number: {
            in: numbers,
          },
        },
        select: {
          number: true,
        },
      });

      if (existing.length > 0) {
        throw new BadRequestException(
          'Existem lojas que ja foram cadastradas. Refaca a validacao.',
        );
      }

      const result = await tx.store.createMany({
        data: preview.rows.map((row) => ({
          number: row.number,
          name: row.name,
        })),
      });

      return {
        message: 'Lojas importadas com sucesso.',
        totalRows: preview.totalRows,
        imported: result.count,
        rejected: 0,
      };
    });
  }
}
