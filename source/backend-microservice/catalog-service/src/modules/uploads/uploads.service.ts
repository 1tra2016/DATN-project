import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  type PutObjectCommandInput,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import { CreatePresignedUrlDto, PresignedUrlResponseDto } from './dtos';

@Injectable()
export class UploadsService {
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly endpoint: string;
  private readonly publicUrl?: string;
  private readonly isCloudflareR2: boolean;

  constructor(private readonly configService: ConfigService) {
    const endpoint = this.configService.get<string>('s3.endpoint');
    const bucket = this.configService.get<string>('s3.bucket');
    const accessKey = this.configService.get<string>('s3.accessKey');
    const secretKey = this.configService.get<string>('s3.secretKey');
    const region = this.configService.get<string>('s3.region');
    const publicUrl = this.configService.get<string>('s3.publicUrl');
    const isCloudflareR2 = endpoint?.includes('.r2.cloudflarestorage.com') ?? false;

    if (
      !endpoint ||
      !bucket ||
      !accessKey ||
      !secretKey ||
      !region ||
      (isCloudflareR2 && !publicUrl)
    ) {
      throw new Error(
        'S3-compatible storage configuration is incomplete. Check the endpoint, bucket, credentials, region, and public URL for Cloudflare R2.',
      );
    }

    this.bucketName = bucket;
    this.endpoint = endpoint;
    this.publicUrl = publicUrl?.replace(/\/+$/, '');
    this.isCloudflareR2 = isCloudflareR2;

    this.s3Client = new S3Client({
      endpoint: this.endpoint,
      region: region,
      credentials: {
        accessKeyId: accessKey,
        secretAccessKey: secretKey,
      },
      // Keep false to generate standard virtual-host URLs
      forcePathStyle: false,
    });
  }

  /**
   * Generates a temporary presigned URL for PUT uploads.
   *
   * @param dto Input filename and MIME type
   * @returns Presigned URL, unique key, and final public URL
   */
  async generatePresignedUrl(dto: CreatePresignedUrlDto): Promise<PresignedUrlResponseDto> {
    const { fileName, fileType } = dto;

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(fileType)) {
      throw new BadRequestException(`Invalid file type. Allowed formats: ${allowedTypes.join(', ')}`);
    }

    // Sanitize filename & create unique key
    const parts = fileName.split('.');
    const extension = parts.length > 1 ? parts.pop()?.toLowerCase() : '';
    const baseName = parts.join('.');
    const sanitizedBaseName = baseName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 50);

    const uniqueId = randomUUID().toString().substring(0, 8);
    const folder = 'ioc-menu-items'
    const key = `${folder}/${uniqueId}-${sanitizedBaseName}${extension ? `.${extension}` : ''}`;

    // Create PUT command
    const putObjectInput: PutObjectCommandInput = {
      Bucket: this.bucketName,
      Key: key,
      ContentType: fileType,
    };
    const uploadHeaders: Record<string, string> = {
      'Content-Type': fileType,
    };
    if (!this.isCloudflareR2) {
      putObjectInput.ACL = 'public-read';
      uploadHeaders['x-amz-acl'] = 'public-read';
    }
    const command = new PutObjectCommand(putObjectInput);

    try {
      // URL expires in 5 minutes (300 seconds)
      const uploadUrl = await getSignedUrl(this.s3Client, command, {
        expiresIn: 300,
      });

      // Construct public URL
      let fileUrl = '';
      if (this.publicUrl) {
        fileUrl = `${this.publicUrl}/${key}`;
      } else if (this.endpoint.includes('digitaloceanspaces.com')) {
        // DigitalOcean Spaces uses: https://bucket.region.digitaloceanspaces.com/key
        const protocol = this.endpoint.startsWith('https://') ? 'https://' : 'http://';
        const domainOnly = this.endpoint.replace(/\/+$/, '').replace(/^https?:\/\//, '');
        fileUrl = `${protocol}${this.bucketName}.${domainOnly}/${key}`;
      } else {
        // Path-style fallback
        fileUrl = `${this.endpoint.replace(/\/+$/, '')}/${this.bucketName}/${key}`;
      }

      return {
        uploadUrl,
        fileUrl,
        key,
        uploadHeaders,
      };
    } catch (error) {
      throw new BadRequestException(`Failed to generate presigned URL: ${error instanceof Error ? error.message : 'Unknown S3 error'}`);
    }
  }
}
