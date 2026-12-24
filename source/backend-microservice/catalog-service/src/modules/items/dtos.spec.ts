import { validate } from 'class-validator';
import { UpdateItemDto } from './dtos';

describe('UpdateItemDto.categoryId', () => {
  it.each([[undefined, 0], [1, 0], [null, 1]])('validates category %s', async (categoryId, errors) => {
    const dto = Object.assign(new UpdateItemDto(), { categoryId });
    expect((await validate(dto)).filter(e => e.property === 'categoryId')).toHaveLength(errors);
  });
});
