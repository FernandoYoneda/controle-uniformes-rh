import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import PDFDocument = require('pdfkit');

import {
  UniformMovementStatus,
  UniformMovementType,
} from '../../generated/prisma/client';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UniformReceiptsService {
  constructor(private readonly prisma: PrismaService) {}

  async generateBatchReceipt(
    batchId: string,
    type: 'delivery' | 'return',
  ): Promise<Buffer> {
    const batch = await this.prisma.uniformServiceBatch.findUnique({
      where: { id: batchId },
      include: {
        employee: true,
        movements: {
          orderBy: { createdAt: 'asc' },
          include: { variant: { include: { product: true, size: true } } },
        },
      },
    });

    if (!batch) {
      throw new NotFoundException('Atendimento não encontrado.');
    }
    const expected = type === 'delivery' ? UniformMovementType.DELIVERY : UniformMovementType.RETURN;
    if (
      batch.type !== expected ||
      batch.movements.length === 0 ||
      batch.movements.some(
        (movement) =>
          movement.type !== expected ||
          movement.status !== UniformMovementStatus.APPROVED ||
          movement.employeeId !== batch.employeeId,
      )
    ) {
      throw new BadRequestException('Atendimento inválido para este comprovante.');
    }

    const doc = new PDFDocument({
      size: 'A4',
      margin: 45,
      info: {
        Title: type === 'delivery'
          ? 'Termo de entrega de uniformes'
          : 'Termo de devolução de uniformes',
        Author: 'CASABELLA - Recursos Humanos',
      },
    });

    const chunks: Buffer[] = [];
    const date = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(batch.createdAt);
    const label = type === 'delivery' ? 'ENTREGA' : 'DEVOLUÇÃO';
    const total = batch.movements.reduce((sum, item) => sum + item.quantity, 0);
    const left = 45;
    const width = 505;
    const pageBottom = 725;
    const columns = [46, 97, 312, 355, 399, 451];

    const heading = (continued = false) => {
      doc.fillColor('#083b3f').font('Helvetica-Bold').fontSize(16)
        .text('CASABELLA  |  RH', left, 48, { width, align: 'center' });
      doc.fillColor('#18272b').font('Helvetica-Bold').fontSize(11)
        .text(`TERMO DE ${label} DE UNIFORMES${continued ? ' (CONTINUAÇÃO)' : ''}`,
          left, doc.y + 5, { width, align: 'center' });

      let y = doc.y + 17;
      const information = [
        `Atendimento: ${batch.id}`,
        `Data: ${date}`,
        `Colaborador: ${batch.employee.name}`,
        `Matrícula: ${batch.employee.registration}`,
        `Loja histórica: ${batch.storeNumber ?? '-'} - ${batch.storeName ?? '-'}`,
      ];
      doc.fillColor('#253b3d').font('Helvetica').fontSize(9);
      for (const line of information) {
        doc.text(line, left, y, { width, lineGap: 1 });
        y = doc.y + 2;
      }
      doc.y = y + 10;
    };

    const tableHeader = () => {
      const y = doc.y;
      doc.fillColor('#e8f2f1').rect(left, y, width, 25).fill();
      doc.fillColor('#183b3d').font('Helvetica-Bold').fontSize(8);
      doc.text('CÓDIGO', columns[0], y + 7, { width: 45 });
      doc.text('PRODUTO', columns[1], y + 7, { width: 208 });
      doc.text('TAM.', columns[2], y + 7, { width: 38 });
      doc.text('QTD.', columns[3], y + 7, { width: 36 });
      doc.text('COND.', columns[4], y + 7, { width: 47 });
      doc.text(type === 'delivery' ? 'MOTIVO' : 'DESTINO',
        columns[5], y + 7, { width: 95 });
      doc.y = y + 31;
    };

    const nextPage = (includeTableHeader = true) => {
      doc.addPage();
      heading(true);
      if (includeTableHeader) {
        tableHeader();
      }
    };

    return new Promise<Buffer>((resolve, reject) => {
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      heading();
      tableHeader();
      for (const item of batch.movements) {
        const product = item.variant.product;
        const size = item.variant.size;
        const condition = item.condition === 'NEW' ? 'Novo' : 'Usado';
        const destination = type === 'delivery'
          ? (item.deliveryReason === 'ADMISSION' ? 'Admissão' : 'Reposição')
          : (item.returnCondition === 'DISCARDED' ? 'Descartado' : 'Usado');

        doc.font('Helvetica').fontSize(8);
        const productHeight = doc.heightOfString(product.name, { width: 205 });
        const rowHeight = Math.max(26, productHeight + 12);
        if (doc.y + rowHeight > pageBottom) {
          nextPage();
        }

        const y = doc.y;
        doc.fillColor('#253b3d').font('Helvetica').fontSize(8);
        doc.text(product.code, columns[0], y + 5, { width: 45 });
        doc.text(product.name, columns[1], y + 5, { width: 205 });
        doc.text(size.name, columns[2], y + 5, { width: 35 });
        doc.text(String(item.quantity), columns[3], y + 5, { width: 35 });
        doc.text(condition, columns[4], y + 5, { width: 45 });
        doc.text(destination, columns[5], y + 5, { width: 95 });
        doc.strokeColor('#d9e2e1')
          .moveTo(left, y + rowHeight)
          .lineTo(left + width, y + rowHeight)
          .stroke();
        doc.y = y + rowHeight + 3;
      }

      // PDFKit mantém a posição X da última célula. Cada bloco abaixo
      // recebe X e largura explícitos para evitar texto comprimido à direita.
      let y = doc.y + 14;
      const ensureSpace = (needed: number) => {
        if (y + needed > pageBottom) {
          nextPage(false);
          y = doc.y + 10;
        }
      };

      ensureSpace(25);
      doc.fillColor('#0a5555').font('Helvetica-Bold').fontSize(10)
        .text(`TOTAL: ${total} UNIDADE(S)  |  ${batch.movements.length} ITEM(NS)`,
          left, y, { width, align: 'left' });
      y = doc.y + 17;

      const notes = batch.notes?.trim();
      if (notes) {
        doc.font('Helvetica').fontSize(9);
        const notesHeight = doc.heightOfString(notes, { width, lineGap: 2 });
        ensureSpace(notesHeight + 42);
        doc.fillColor('#183b3d').font('Helvetica-Bold').fontSize(9)
          .text('OBSERVAÇÕES', left, y, { width });
        y = doc.y + 6;
        doc.fillColor('#26373a').font('Helvetica').fontSize(9)
          .text(notes, left, y, { width, lineGap: 2 });
        y = doc.y + 18;
      }

      ensureSpace(135);
      const declaration = type === 'delivery'
        ? 'Declaro que recebi os uniformes relacionados neste termo, nas quantidades e condições descritas.'
        : 'Declaro que devolvi os uniformes relacionados neste termo, nas quantidades e condições descritas.';
      doc.fillColor('#222').font('Helvetica').fontSize(9)
        .text(declaration, left, y, { width, lineGap: 2 });

      const signatureY = doc.y + 57;
      doc.strokeColor('#333')
        .moveTo(55, signatureY).lineTo(260, signatureY).stroke()
        .moveTo(325, signatureY).lineTo(530, signatureY).stroke();
      doc.fillColor('#222').font('Helvetica').fontSize(9)
        .text('Assinatura do colaborador', 55, signatureY + 8, {
          width: 205, align: 'center',
        });
      doc.text('Assinatura do responsável - RH', 325, signatureY + 8, {
        width: 205, align: 'center',
      });

      doc.fillColor('#777').font('Helvetica').fontSize(8)
        .text('CASABELLA - Controle de Uniformes RH | Registro eletrônico do atendimento',
          left, 786, { width, align: 'center', lineBreak: false });
      doc.end();
    });
  }

  async generateReceipt(
    movementId: string,
    type: 'delivery' | 'return',
  ): Promise<Buffer> {
    const movement = await this.prisma.uniformStockMovement.findUnique({
      where: { id: movementId },
      include: {
        employee: {
          include: {
            store: true,
          },
        },
        variant: {
          include: {
            product: true,
            size: true,
          },
        },
      },
    });

    if (!movement) {
      throw new NotFoundException('Movimentação não encontrada.');
    }

    const expectedType =
      type === 'delivery'
        ? UniformMovementType.DELIVERY
        : UniformMovementType.RETURN;

    if (movement.type !== expectedType) {
      throw new BadRequestException(
        'A movimentação não corresponde ao tipo de comprovante solicitado.',
      );
    }

    if (movement.status !== UniformMovementStatus.APPROVED) {
      throw new BadRequestException(
        'Somente movimentações aprovadas possuem comprovante.',
      );
    }

    if (!movement.employee) {
      throw new BadRequestException(
        'A movimentação não possui colaborador vinculado.',
      );
    }

    const employee = movement.employee;
    const variant = movement.variant;

    const document = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: {
        Title:
          type === 'delivery'
            ? 'Comprovante de Entrega de Uniforme'
            : 'Comprovante de Devolução de Uniforme',
        Author: 'CASABELLA - Recursos Humanos',
      },
    });

    const chunks: Buffer[] = [];

    return new Promise<Buffer>((resolve, reject) => {
      document.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
      });

      document.on('end', () => {
        resolve(Buffer.concat(chunks));
      });

      document.on('error', reject);

      const title =
        type === 'delivery'
          ? 'COMPROVANTE DE ENTREGA DE UNIFORME'
          : 'COMPROVANTE DE DEVOLUÇÃO DE UNIFORME';

      const date = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(movement.createdAt);

      const text = (label: string, value: string) => {
        document
          .font('Helvetica-Bold')
          .fontSize(10)
          .text(`${label}: `, { continued: true })
          .font('Helvetica')
          .text(value);
        document.moveDown(0.5);
      };

      document
        .font('Helvetica-Bold')
        .fontSize(17)
        .text('CASABELLA  |  RH', {
          align: 'center',
        });

      document.moveDown(0.5);

      document.font('Helvetica-Bold').fontSize(12).text(title, {
        align: 'center',
      });

      document.moveDown(1.5);

      document.font('Helvetica-Bold').fontSize(11).text('DADOS DO COLABORADOR');

      document.moveDown(0.7);

      text('Nome', employee.name);
      text('Matrícula', employee.registration);
      text('Loja', movement.storeNameAtMovement ?? 'Não informada');
      text('Número da loja', movement.storeNumberAtMovement ?? 'Não informado');

      document.moveDown(1);

      document
        .font('Helvetica-Bold')
        .fontSize(11)
        .text('DADOS DA MOVIMENTAÇÃO');

      document.moveDown(0.7);

      text('Data', date);
      text('Código do produto', variant.product.code);
      text('Produto', variant.product.name);
      text('Numeração', variant.size.name);
      text('Quantidade', String(movement.quantity));

      if (type === 'delivery') {
        text('Condição', movement.condition === 'NEW' ? 'Novo' : 'Usado');

        text(
          'Motivo',
          movement.deliveryReason === 'ADMISSION' ? 'Admissão' : 'Reposição',
        );
      } else {
        text(
          'Condição da devolução',
          movement.returnCondition === 'DISCARDED' ? 'Descartado' : 'Usado',
        );
      }

      if (movement.notes) {
        text('Observações', movement.notes);
      }

      document.moveDown(1.5);

      document
        .font('Helvetica')
        .fontSize(10)
        .text(
          type === 'delivery'
            ? 'Declaro que recebi o uniforme descrito neste comprovante.'
            : 'Declaro que realizei a devolução do uniforme descrito neste comprovante.',
          {
            align: 'justify',
          },
        );

      document.moveDown(4);

      const signatureY = document.y;
      const leftX = 55;
      const rightX = 310;
      const lineWidth = 220;

      document
        .moveTo(leftX, signatureY)
        .lineTo(leftX + lineWidth, signatureY)
        .stroke();

      document
        .moveTo(rightX, signatureY)
        .lineTo(rightX + lineWidth, signatureY)
        .stroke();

      document
        .fontSize(9)
        .text('Assinatura do colaborador', leftX, signatureY + 8, {
          width: lineWidth,
          align: 'center',
        });

      document.text('Assinatura do responsável - RH', rightX, signatureY + 8, {
        width: lineWidth,
        align: 'center',
      });

      document
        .fontSize(8)
        .fillColor('gray')
        .text(`Movimentação: ${movement.id}`, 50, 780, {
          align: 'center',
        });

      document.end();
    });
  }
}